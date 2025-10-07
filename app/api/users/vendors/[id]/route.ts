import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';

// Validation schemas
const updateVendorSchema = z.object({
  name: z.string().min(1, 'Name is required').optional(),
  businessName: z.string().min(1, 'Business name is required').optional(),
  businessType: z.enum(['INDIVIDUAL', 'COMPANY', 'NON_PROFIT']).optional(),
  businessAddress: z.object({
    street: z.string().min(1, 'Street address is required'),
    city: z.string().min(1, 'City is required'),
    state: z.string().min(1, 'State is required'),
    zipCode: z.string().min(1, 'ZIP code is required'),
    country: z.string().min(1, 'Country is required'),
  }).optional(),
  taxId: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().url().optional(),
  description: z.string().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
});

// GET /api/users/vendors/[id] - Get specific vendor
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const vendorId = params.id;

    // Check access permissions
    if (session.user.role === 'VENDOR' && session.user.id !== vendorId) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    } else if (session.user.role !== 'ADMIN' && session.user.role !== 'VENDOR') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const vendor = await prisma.user.findFirst({
      where: {
        id: vendorId,
        role: 'VENDOR',
      },
      include: {
        vendorProfile: true,
        products: {
          select: {
            id: true,
            name: true,
            status: true,
            price: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        orders: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        subscriptions: {
          select: {
            id: true,
            planId: true,
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
          },
          where: {
            status: 'ACTIVE',
          },
        },
        _count: {
          select: {
            products: true,
            orders: true,
          }
        }
      }
    });

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Get Stripe account details if available
    let stripeAccount = null;
    if (vendor.stripeAccountId) {
      try {
        stripeAccount = await stripe.accounts.retrieve(vendor.stripeAccountId);
      } catch (error) {
        console.error('Error fetching Stripe account:', error);
      }
    }

    // Get financial summary
    const financialSummary = await prisma.transaction.aggregate({
      where: {
        vendorId: vendorId,
        status: 'COMPLETED',
      },
      _sum: {
        vendorAmount: true,
        platformFee: true,
      },
      _count: {
        _all: true,
      },
    });

    const totalPayouts = await prisma.payout.aggregate({
      where: {
        vendorId: vendorId,
        status: 'COMPLETED',
      },
      _sum: {
        amount: true,
      },
    });

    return NextResponse.json({
      vendor: {
        id: vendor.id,
        name: vendor.name,
        email: vendor.email,
        createdAt: vendor.createdAt,
        updatedAt: vendor.updatedAt,
        vendorProfile: vendor.vendorProfile,
        recentProducts: vendor.products,
        recentOrders: vendor.orders,
        activeSubscriptions: vendor.subscriptions,
        stats: {
          productsCount: vendor._count.products,
          ordersCount: vendor._count.orders,
        },
        stripeAccount,
        financialSummary: {
          totalEarnings: financialSummary._sum.vendorAmount || 0,
          totalPlatformFees: financialSummary._sum.platformFee || 0,
          totalTransactions: financialSummary._count._all,
          totalPayouts: totalPayouts._sum.amount || 0,
          availableBalance: (financialSummary._sum.vendorAmount || 0) - (totalPayouts._sum.amount || 0),
        },
      },
    });

  } catch (error) {
    console.error('Error fetching vendor:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/users/vendors/[id] - Update vendor
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const vendorId = params.id;
    const body = await request.json();
    const data = updateVendorSchema.parse(body);

    // Check access permissions
    const isOwnProfile = session.user.role === 'VENDOR' && session.user.id === vendorId;
    const isAdmin = session.user.role === 'ADMIN';

    if (!isOwnProfile && !isAdmin) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Vendors cannot update their own status
    if (isOwnProfile && data.status) {
      return NextResponse.json({ error: 'Cannot update your own status' }, { status: 403 });
    }

    const vendor = await prisma.user.findFirst({
      where: {
        id: vendorId,
        role: 'VENDOR',
      },
      include: {
        vendorProfile: true,
      }
    });

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Update user and vendor profile
    const updatedVendor = await prisma.$transaction(async (tx) => {
      // Update user fields
      const userUpdateData: any = {};
      if (data.name) {
        userUpdateData.name = data.name;
      }

      let updatedUser = vendor;
      if (Object.keys(userUpdateData).length > 0) {
        updatedUser = await tx.user.update({
          where: { id: vendorId },
          data: userUpdateData,
        });
      }

      // Update vendor profile fields
      const profileUpdateData: any = {};
      if (data.businessName) profileUpdateData.businessName = data.businessName;
      if (data.businessType) profileUpdateData.businessType = data.businessType;
      if (data.businessAddress) profileUpdateData.businessAddress = JSON.stringify(data.businessAddress);
      if (data.taxId !== undefined) profileUpdateData.taxId = data.taxId;
      if (data.phone !== undefined) profileUpdateData.phone = data.phone;
      if (data.website !== undefined) profileUpdateData.website = data.website;
      if (data.description !== undefined) profileUpdateData.description = data.description;
      if (data.status) profileUpdateData.status = data.status;

      let updatedProfile = vendor.vendorProfile;
      if (Object.keys(profileUpdateData).length > 0) {
        updatedProfile = await tx.vendorProfile.update({
          where: { userId: vendorId },
          data: profileUpdateData,
        });
      }

      return {
        ...updatedUser,
        vendorProfile: updatedProfile,
      };
    });

    // If status was approved, create Stripe account link if needed
    let accountLink = null;
    if (data.status === 'APPROVED' && vendor.stripeAccountId) {
      try {
        const stripeAccount = await stripe.accounts.retrieve(vendor.stripeAccountId);
        if (!stripeAccount.details_submitted) {
          accountLink = await stripe.accountLinks.create({
            account: vendor.stripeAccountId,
            refresh_url: `${process.env.NEXTAUTH_URL}/vendor/onboarding?refresh=true`,
            return_url: `${process.env.NEXTAUTH_URL}/vendor/onboarding?success=true`,
            type: 'account_onboarding',
          });
        }
      } catch (error) {
        console.error('Error creating account link:', error);
      }
    }

    return NextResponse.json({
      vendor: {
        id: updatedVendor.id,
        name: updatedVendor.name,
        email: updatedVendor.email,
        createdAt: updatedVendor.createdAt,
        updatedAt: updatedVendor.updatedAt,
        vendorProfile: updatedVendor.vendorProfile,
      },
      stripeAccountLink: accountLink?.url,
    });

  } catch (error) {
    console.error('Error updating vendor:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid vendor data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/users/vendors/[id] - Delete/Suspend vendor
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin can delete vendors
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const vendorId = params.id;

    const vendor = await prisma.user.findFirst({
      where: {
        id: vendorId,
        role: 'VENDOR',
      },
      include: {
        vendorProfile: true,
        products: {
          select: { id: true },
        },
        orders: {
          select: { id: true, status: true },
        },
      }
    });

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Check if vendor has active orders
    const activeOrders = vendor.orders.filter(order => 
      ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'].includes(order.status)
    );

    if (activeOrders.length > 0) {
      return NextResponse.json({ 
        error: `Cannot delete vendor with ${activeOrders.length} active orders. Suspend instead.` 
      }, { status: 400 });
    }

    // Suspend instead of delete if vendor has products or completed orders
    if (vendor.products.length > 0 || vendor.orders.length > 0) {
      const suspendedVendor = await prisma.vendorProfile.update({
        where: { userId: vendorId },
        data: { status: 'SUSPENDED' },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              createdAt: true,
              updatedAt: true,
            }
          }
        }
      });

      return NextResponse.json({
        message: 'Vendor suspended due to existing products/orders',
        vendor: {
          ...suspendedVendor.user,
          vendorProfile: suspendedVendor,
        },
      });
    }

    // Safe to delete - no products or orders
    await prisma.$transaction(async (tx) => {
      await tx.vendorProfile.delete({
        where: { userId: vendorId },
      });
      await tx.user.delete({
        where: { id: vendorId },
      });
    });

    return NextResponse.json({
      message: 'Vendor deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting vendor:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}