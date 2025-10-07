import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';

// Validation schemas
const createPayoutSchema = z.object({
  vendorId: z.string().min(1, 'Vendor ID is required'),
  amount: z.number().positive('Amount must be positive'),
  currency: z.string().length(3, 'Currency must be 3 characters').default('USD'),
  description: z.string().optional(),
});

const querySchema = z.object({
  vendorId: z.string().optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

// GET /api/payments/payouts - Get payouts
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause based on user role
    let whereClause: any = {};

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role === 'ADMIN' || session.user.role === 'FINANCE') {
      // Admin and Finance can see all payouts
      if (query.vendorId) {
        whereClause.vendorId = query.vendorId;
      }
    } else {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Apply filters
    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.startDate || query.endDate) {
      whereClause.createdAt = {};
      if (query.startDate) {
        whereClause.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        whereClause.createdAt.lte = new Date(query.endDate);
      }
    }

    // Get payouts with pagination
    const [payouts, total] = await Promise.all([
      prisma.payout.findMany({
        where: whereClause,
        include: {
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.payout.count({ where: whereClause }),
    ]);

    // Calculate summary statistics
    const summary = await prisma.payout.aggregate({
      where: whereClause,
      _sum: {
        amount: true,
      },
      _count: {
        _all: true,
      },
    });

    return NextResponse.json({
      payouts,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
      summary: {
        totalAmount: summary._sum.amount || 0,
        totalCount: summary._count._all,
      },
    });

  } catch (error) {
    console.error('Error fetching payouts:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/payments/payouts - Create new payout
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin and finance can create payouts
    if (session.user.role !== 'ADMIN' && session.user.role !== 'FINANCE') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const data = createPayoutSchema.parse(body);

    // Verify vendor exists
    const vendor = await prisma.user.findFirst({
      where: {
        id: data.vendorId,
        role: 'VENDOR',
      },
      select: {
        id: true,
        name: true,
        email: true,
        stripeAccountId: true,
      }
    });

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Check if vendor has Stripe Connect account
    if (!vendor.stripeAccountId) {
      return NextResponse.json({ 
        error: 'Vendor does not have a connected Stripe account' 
      }, { status: 400 });
    }

    // Calculate available balance for vendor
    const vendorTransactions = await prisma.transaction.aggregate({
      where: {
        vendorId: data.vendorId,
        status: 'COMPLETED',
      },
      _sum: {
        vendorAmount: true,
      },
    });

    const previousPayouts = await prisma.payout.aggregate({
      where: {
        vendorId: data.vendorId,
        status: {
          in: ['COMPLETED', 'PROCESSING'],
        },
      },
      _sum: {
        amount: true,
      },
    });

    const availableBalance = (vendorTransactions._sum.vendorAmount || 0) - (previousPayouts._sum.amount || 0);

    if (data.amount > availableBalance) {
      return NextResponse.json({ 
        error: `Insufficient balance. Available: $${availableBalance.toFixed(2)}` 
      }, { status: 400 });
    }

    // Create payout record
    const payout = await prisma.payout.create({
      data: {
        vendorId: data.vendorId,
        amount: data.amount,
        currency: data.currency,
        status: 'PENDING',
        description: data.description,
        metadata: JSON.stringify({
          createdBy: session.user.id,
          availableBalance,
        }),
      },
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
          }
        }
      }
    });

    // Create Stripe transfer
    try {
      const transfer = await stripe.transfers.create({
        amount: Math.round(data.amount * 100), // Convert to cents
        currency: data.currency.toLowerCase(),
        destination: vendor.stripeAccountId,
        description: data.description || `Payout to ${vendor.name}`,
        metadata: {
          payoutId: payout.id,
          vendorId: data.vendorId,
        },
      });

      // Update payout with Stripe transfer ID
      const updatedPayout = await prisma.payout.update({
        where: { id: payout.id },
        data: {
          stripeTransferId: transfer.id,
          status: 'PROCESSING',
        },
        include: {
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            }
          }
        }
      });

      return NextResponse.json({
        payout: updatedPayout,
        stripeTransfer: transfer,
      }, { status: 201 });

    } catch (stripeError: any) {
      console.error('Stripe transfer error:', stripeError);
      
      // Update payout status to failed
      await prisma.payout.update({
        where: { id: payout.id },
        data: {
          status: 'FAILED',
          metadata: JSON.stringify({
            ...JSON.parse(payout.metadata as string || '{}'),
            stripeError: stripeError.message,
          }),
        },
      });

      return NextResponse.json({ 
        error: 'Failed to create Stripe transfer',
        details: stripeError.message 
      }, { status: 400 });
    }

  } catch (error) {
    console.error('Error creating payout:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payout data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}