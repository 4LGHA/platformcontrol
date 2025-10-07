import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';

// Validation schemas
const updatePayoutSchema = z.object({
  status: z.enum(['CANCELED']).optional(),
  description: z.string().optional(),
});

// GET /api/payments/payouts/[id] - Get specific payout
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payoutId = params.id;

    // Build where clause based on user role
    let whereClause: any = { id: payoutId };

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role !== 'ADMIN' && session.user.role !== 'FINANCE') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const payout = await prisma.payout.findFirst({
      where: whereClause,
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
            stripeAccountId: true,
          }
        }
      }
    });

    if (!payout) {
      return NextResponse.json({ error: 'Payout not found' }, { status: 404 });
    }

    // Get Stripe transfer details if available
    let stripeTransfer = null;
    if (payout.stripeTransferId) {
      try {
        stripeTransfer = await stripe.transfers.retrieve(payout.stripeTransferId);
      } catch (error) {
        console.error('Error fetching Stripe transfer:', error);
      }
    }

    // Get related transactions for this vendor
    const relatedTransactions = await prisma.transaction.findMany({
      where: {
        vendorId: payout.vendorId,
        status: 'COMPLETED',
        createdAt: {
          lte: payout.createdAt,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
          }
        }
      }
    });

    return NextResponse.json({
      payout: {
        ...payout,
        stripeTransfer,
        relatedTransactions,
      },
    });

  } catch (error) {
    console.error('Error fetching payout:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/payments/payouts/[id] - Update payout
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin and finance can update payouts
    if (session.user.role !== 'ADMIN' && session.user.role !== 'FINANCE') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const payoutId = params.id;
    const body = await request.json();
    const data = updatePayoutSchema.parse(body);

    const payout = await prisma.payout.findUnique({
      where: { id: payoutId },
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

    if (!payout) {
      return NextResponse.json({ error: 'Payout not found' }, { status: 404 });
    }

    // Handle status updates
    if (data.status === 'CANCELED') {
      // Can only cancel pending or processing payouts
      if (payout.status !== 'PENDING' && payout.status !== 'PROCESSING') {
        return NextResponse.json({ 
          error: 'Can only cancel pending or processing payouts' 
        }, { status: 400 });
      }

      // Cancel Stripe transfer if it exists
      if (payout.stripeTransferId && payout.status === 'PROCESSING') {
        try {
          // Note: Stripe transfers cannot be canceled once created
          // This would typically require creating a reversal
          const reversal = await stripe.transfers.createReversal(payout.stripeTransferId, {
            amount: Math.round(payout.amount * 100), // Convert to cents
            description: `Canceled payout ${payout.id}`,
            metadata: {
              payoutId: payout.id,
              canceledBy: session.user.id,
            },
          });

          // Update payout with reversal info
          const updatedPayout = await prisma.payout.update({
            where: { id: payoutId },
            data: {
              status: 'CANCELED',
              description: data.description || payout.description,
              metadata: JSON.stringify({
                ...JSON.parse(payout.metadata as string || '{}'),
                canceledBy: session.user.id,
                canceledAt: new Date().toISOString(),
                stripeReversalId: reversal.id,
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

          return NextResponse.json({
            payout: updatedPayout,
            stripeReversal: reversal,
          });

        } catch (stripeError: any) {
          console.error('Stripe reversal error:', stripeError);
          return NextResponse.json({ 
            error: 'Failed to cancel Stripe transfer',
            details: stripeError.message 
          }, { status: 400 });
        }
      } else {
        // Just update status for pending payouts
        const updatedPayout = await prisma.payout.update({
          where: { id: payoutId },
          data: {
            status: 'CANCELED',
            description: data.description || payout.description,
            metadata: JSON.stringify({
              ...JSON.parse(payout.metadata as string || '{}'),
              canceledBy: session.user.id,
              canceledAt: new Date().toISOString(),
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

        return NextResponse.json({
          payout: updatedPayout,
        });
      }
    }

    // Update description only
    if (data.description && data.description !== payout.description) {
      const updatedPayout = await prisma.payout.update({
        where: { id: payoutId },
        data: {
          description: data.description,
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
      });
    }

    return NextResponse.json({
      payout,
      message: 'No changes made',
    });

  } catch (error) {
    console.error('Error updating payout:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payout data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/payments/payouts/[id] - Delete payout (admin only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin can delete payouts
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const payoutId = params.id;

    const payout = await prisma.payout.findUnique({
      where: { id: payoutId },
    });

    if (!payout) {
      return NextResponse.json({ error: 'Payout not found' }, { status: 404 });
    }

    // Can only delete failed or canceled payouts
    if (payout.status !== 'FAILED' && payout.status !== 'CANCELED') {
      return NextResponse.json({ 
        error: 'Can only delete failed or canceled payouts' 
      }, { status: 400 });
    }

    await prisma.payout.delete({
      where: { id: payoutId },
    });

    return NextResponse.json({
      message: 'Payout deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting payout:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}