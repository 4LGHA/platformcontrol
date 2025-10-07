import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';
import bcrypt from 'bcryptjs';

// Validation schemas
const createVendorSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  businessName: z.string().min(1, 'Business name is required'),
  businessType: z.enum(['INDIVIDUAL', 'COMPANY', 'NON_PROFIT']),
  businessAddress: z.object({
    street: z.string().min(1, 'Street address is required'),
    city: z.string().min(1, 'City is required'),
    state: z.string().min(1, 'State is required'),
    zipCode: z.string().min(1, 'ZIP code is required'),
    country: z.string().min(1, 'Country is required'),
  }),
  taxId: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().url().optional(),
  description: z.string().optional(),
});

const querySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
  businessType: z.enum(['INDIVIDUAL', 'COMPANY', 'NON_PROFIT']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  sortBy: z.enum(['name', 'email', 'createdAt', 'businessName']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// GET /api/users/vendors - Get vendors list
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin can view all vendors
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    let whereClause: any = {
      role: 'VENDOR',
    };

    if (query.status) {
      whereClause.vendorProfile = {
        status: query.status,
      };
    }

    if (query.businessType) {
      whereClause.vendorProfile = {
        ...whereClause.vendorProfile,
        businessType: query.businessType,
      };
    }

    if (query.search) {
      whereClause.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { vendorProfile: { businessName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    // Get vendors with pagination
    const [vendors, total] = await Promise.all([
      prisma.user.findMany({
        where: whereClause,
        include: {
          vendorProfile: true,
          _count: {
            select: {
              products: true,
              orders: true,
            }
          }
        },
        orderBy: { [query.sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.user.count({ where: whereClause }),
    ]);

    // Calculate summary statistics
    const statusCounts = await prisma.vendorProfile.groupBy({
      by: ['status'],
      _count: {
        _all: true,
      },
    });

    return NextResponse.json({
      vendors: vendors.map(vendor => ({
        id: vendor.id,
        name: vendor.name,
        email: vendor.email,
        createdAt: vendor.createdAt,
        updatedAt: vendor.updatedAt,
        vendorProfile: vendor.vendorProfile,
        stats: {
          productsCount: vendor._count.products,
          ordersCount: vendor._count.orders,
        },
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
      summary: {
        total,
        statusCounts: statusCounts.reduce((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {} as Record<string, number>),
      },
    });

  } catch (error) {
    console.error('Error fetching vendors:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/users/vendors - Create new vendor
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin can create vendors
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const data = createVendorSchema.parse(body);

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      return NextResponse.json({ error: 'User with this email already exists' }, { status: 400 });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(data.password, 12);

    // Create Stripe Connect account
    let stripeAccountId = null;
    try {
      const stripeAccount = await stripe.accounts.create({
        type: 'express',
        country: data.businessAddress.country,
        email: data.email,
        business_type: data.businessType.toLowerCase() as any,
        metadata: {
          businessName: data.businessName,
          vendorEmail: data.email,
        },
      });
      stripeAccountId = stripeAccount.id;
    } catch (stripeError) {
      console.error('Error creating Stripe account:', stripeError);
      // Continue without Stripe account - can be set up later
    }

    // Create user and vendor profile in transaction
    const vendor = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          email: data.email,
          password: hashedPassword,
          role: 'VENDOR',
          stripeAccountId,
        },
      });

      const vendorProfile = await tx.vendorProfile.create({
        data: {
          userId: user.id,
          businessName: data.businessName,
          businessType: data.businessType,
          businessAddress: JSON.stringify(data.businessAddress),
          taxId: data.taxId,
          phone: data.phone,
          website: data.website,
          description: data.description,
          status: 'PENDING',
        },
      });

      return {
        ...user,
        vendorProfile,
      };
    });

    // Create Stripe account link for onboarding if account was created
    let accountLink = null;
    if (stripeAccountId) {
      try {
        accountLink = await stripe.accountLinks.create({
          account: stripeAccountId,
          refresh_url: `${process.env.NEXTAUTH_URL}/vendor/onboarding?refresh=true`,
          return_url: `${process.env.NEXTAUTH_URL}/vendor/onboarding?success=true`,
          type: 'account_onboarding',
        });
      } catch (error) {
        console.error('Error creating account link:', error);
      }
    }

    return NextResponse.json({
      vendor: {
        id: vendor.id,
        name: vendor.name,
        email: vendor.email,
        createdAt: vendor.createdAt,
        vendorProfile: vendor.vendorProfile,
      },
      stripeAccountLink: accountLink?.url,
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating vendor:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid vendor data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}