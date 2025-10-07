import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const updateProfileSchema = z.object({
  name: z.string().min(1, 'Name is required').optional(),
  bio: z.string().max(500, 'Bio must be less than 500 characters').optional(),
  avatar: z.string().url('Invalid avatar URL').optional(),
  phone: z.string().optional(),
  dateOfBirth: z.string().datetime().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  language: z.string().optional(),
  timezone: z.string().optional(),
  marketingEmails: z.boolean().optional(),
  orderUpdates: z.boolean().optional(),
  securityAlerts: z.boolean().optional(),
})

const updateAddressSchema = z.object({
  type: z.enum(['BILLING', 'SHIPPING']),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  company: z.string().optional(),
  address1: z.string().min(1, 'Address is required'),
  address2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State is required'),
  postalCode: z.string().min(1, 'Postal code is required'),
  country: z.string().min(1, 'Country is required'),
  isDefault: z.boolean().default(false),
})

// GET /api/users/profile - Get current user's profile
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        profile: true,
        addresses: {
          orderBy: { isDefault: 'desc' },
        },
        _count: {
          select: {
            orders: true,
            reviews: true,
            products: true, // For vendors
          },
        },
      },
    })

    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      )
    }

    // Calculate user statistics
    const stats = await getUserStats(session.user.id)

    return NextResponse.json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
        profile: user.profile,
        addresses: user.addresses,
        stats: {
          totalOrders: user._count.orders,
          totalReviews: user._count.reviews,
          totalProducts: user._count.products,
          ...stats,
        },
      },
    })
  } catch (error) {
    console.error('Error fetching user profile:', error)
    return NextResponse.json(
      { error: 'Failed to fetch profile' },
      { status: 500 }
    )
  }
}

// PUT /api/users/profile - Update current user's profile
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = updateProfileSchema.parse(body)

    const updatedUser = await prisma.$transaction(async (tx) => {
      // Update user basic info
      const userUpdate: any = {}
      if (validatedData.name) {
        userUpdate.name = validatedData.name
      }

      let user = session.user
      if (Object.keys(userUpdate).length > 0) {
        user = await tx.user.update({
          where: { id: session.user.id },
          data: userUpdate,
        })
      }

      // Update or create user profile
      const profileData = {
        bio: validatedData.bio,
        avatar: validatedData.avatar,
        phone: validatedData.phone,
        dateOfBirth: validatedData.dateOfBirth ? new Date(validatedData.dateOfBirth) : undefined,
        gender: validatedData.gender,
        language: validatedData.language,
        timezone: validatedData.timezone,
        marketingEmails: validatedData.marketingEmails,
        orderUpdates: validatedData.orderUpdates,
        securityAlerts: validatedData.securityAlerts,
      }

      // Remove undefined values
      const cleanProfileData = Object.fromEntries(
        Object.entries(profileData).filter(([_, value]) => value !== undefined)
      )

      const profile = await tx.userProfile.upsert({
        where: { userId: session.user.id },
        update: cleanProfileData,
        create: {
          userId: session.user.id,
          ...cleanProfileData,
        },
      })

      return { user, profile }
    })

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully',
      data: {
        user: updatedUser.user,
        profile: updatedUser.profile,
      },
    })
  } catch (error) {
    console.error('Error updating user profile:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid profile data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update profile' },
      { status: 500 }
    )
  }
}

async function getUserStats(userId: string) {
  try {
    const [orderStats, reviewStats, vendorStats] = await Promise.all([
      // Order statistics
      prisma.order.aggregate({
        where: { customerId: userId },
        _sum: { totalAmount: true },
        _count: true,
      }),
      
      // Review statistics
      prisma.productReview.aggregate({
        where: { userId },
        _avg: { rating: true },
        _count: true,
      }),
      
      // Vendor statistics (if user is a vendor)
      prisma.product.aggregate({
        where: { vendorId: userId },
        _sum: { totalSales: true },
        _count: true,
      }),
    ])

    return {
      totalSpent: orderStats._sum.totalAmount || 0,
      averageOrderValue: orderStats._count > 0 ? (orderStats._sum.totalAmount || 0) / orderStats._count : 0,
      averageReviewRating: reviewStats._avg.rating || 0,
      totalProductsSold: vendorStats._sum.totalSales || 0,
      totalProductsListed: vendorStats._count || 0,
    }
  } catch (error) {
    console.error('Error calculating user stats:', error)
    return {
      totalSpent: 0,
      averageOrderValue: 0,
      averageReviewRating: 0,
      totalProductsSold: 0,
      totalProductsListed: 0,
    }
  }
}

