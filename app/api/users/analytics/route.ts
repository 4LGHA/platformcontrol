import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const analyticsQuerySchema = z.object({
  period: z.enum(['7d', '30d', '90d', '1y', 'all']).default('30d'),
  type: z.enum(['customer', 'vendor', 'admin']).optional(),
})

// GET /api/users/analytics - Get user analytics
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    const validatedQuery = analyticsQuerySchema.parse(queryParams)

    // Calculate date range
    const dateRange = getDateRange(validatedQuery.period)
    const userRole = session.user.role

    let analytics: any = {}

    // Customer Analytics
    if (userRole === 'CUSTOMER' || validatedQuery.type === 'customer') {
      analytics.customer = await getCustomerAnalytics(session.user.id, dateRange)
    }

    // Vendor Analytics
    if (userRole === 'VENDOR' || validatedQuery.type === 'vendor') {
      analytics.vendor = await getVendorAnalytics(session.user.id, dateRange)
    }

    // Admin Analytics
    if (userRole === 'ADMIN' || validatedQuery.type === 'admin') {
      analytics.admin = await getAdminAnalytics(dateRange)
    }

    return NextResponse.json({
      success: true,
      data: {
        period: validatedQuery.period,
        dateRange,
        userRole,
        analytics,
      },
    })
  } catch (error) {
    console.error('Error fetching user analytics:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to fetch analytics' },
      { status: 500 }
    )
  }
}

function getDateRange(period: string) {
  const now = new Date()
  let startDate: Date

  switch (period) {
    case '7d':
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      break
    case '30d':
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      break
    case '90d':
      startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
      break
    case '1y':
      startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)
      break
    case 'all':
    default:
      startDate = new Date('2020-01-01') // Platform start date
      break
  }

  return { startDate, endDate: now }
}

async function getCustomerAnalytics(userId: string, dateRange: { startDate: Date; endDate: Date }) {
  try {
    const [orderStats, spendingTrend, categoryBreakdown, recentActivity] = await Promise.all([
      // Order statistics
      prisma.order.aggregate({
        where: {
          customerId: userId,
          createdAt: {
            gte: dateRange.startDate,
            lte: dateRange.endDate,
          },
        },
        _count: true,
        _sum: { totalAmount: true },
        _avg: { totalAmount: true },
      }),

      // Spending trend (monthly)
      prisma.$queryRaw`
        SELECT 
          DATE_TRUNC('month', "createdAt") as month,
          COUNT(*)::int as order_count,
          SUM("totalAmount")::float as total_spent
        FROM "Order" 
        WHERE "customerId" = ${userId}
          AND "createdAt" >= ${dateRange.startDate}
          AND "createdAt" <= ${dateRange.endDate}
        GROUP BY DATE_TRUNC('month', "createdAt")
        ORDER BY month DESC
      `,

      // Category breakdown
      prisma.$queryRaw`
        SELECT 
          c.name as category_name,
          COUNT(oi.*)::int as items_purchased,
          SUM(oi.price * oi.quantity)::float as total_spent
        FROM "OrderItem" oi
        JOIN "Product" p ON oi."productId" = p.id
        JOIN "Category" c ON p."categoryId" = c.id
        JOIN "Order" o ON oi."orderId" = o.id
        WHERE o."customerId" = ${userId}
          AND o."createdAt" >= ${dateRange.startDate}
          AND o."createdAt" <= ${dateRange.endDate}
        GROUP BY c.id, c.name
        ORDER BY total_spent DESC
        LIMIT 10
      `,

      // Recent activity
      prisma.order.findMany({
        where: {
          customerId: userId,
          createdAt: {
            gte: dateRange.startDate,
            lte: dateRange.endDate,
          },
        },
        include: {
          items: {
            include: {
              product: {
                select: {
                  name: true,
                  images: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ])

    return {
      summary: {
        totalOrders: orderStats._count,
        totalSpent: orderStats._sum.totalAmount || 0,
        averageOrderValue: orderStats._avg.totalAmount || 0,
      },
      spendingTrend,
      categoryBreakdown,
      recentActivity: recentActivity.map(order => ({
        id: order.id,
        orderNumber: order.orderNumber,
        totalAmount: order.totalAmount,
        status: order.status,
        createdAt: order.createdAt,
        itemCount: order.items.length,
        items: order.items.slice(0, 3).map(item => ({
          productName: item.product.name,
          quantity: item.quantity,
          price: item.price,
        })),
      })),
    }
  } catch (error) {
    console.error('Error fetching customer analytics:', error)
    return null
  }
}

async function getVendorAnalytics(userId: string, dateRange: { startDate: Date; endDate: Date }) {
  try {
    const [salesStats, revenueTrend, topProducts, orderStats] = await Promise.all([
      // Sales statistics
      prisma.transaction.aggregate({
        where: {
          vendorId: userId,
          createdAt: {
            gte: dateRange.startDate,
            lte: dateRange.endDate,
          },
          status: 'COMPLETED',
        },
        _count: true,
        _sum: { 
          amount: true,
          vendorAmount: true,
          platformFee: true,
        },
      }),

      // Revenue trend (monthly)
      prisma.$queryRaw`
        SELECT 
          DATE_TRUNC('month', "createdAt") as month,
          COUNT(*)::int as transaction_count,
          SUM("vendorAmount")::float as revenue,
          SUM("platformFee")::float as fees_paid
        FROM "Transaction" 
        WHERE "vendorId" = ${userId}
          AND "createdAt" >= ${dateRange.startDate}
          AND "createdAt" <= ${dateRange.endDate}
          AND status = 'COMPLETED'
        GROUP BY DATE_TRUNC('month', "createdAt")
        ORDER BY month DESC
      `,

      // Top selling products
      prisma.$queryRaw`
        SELECT 
          p.id,
          p.name,
          p.price,
          COUNT(oi.*)::int as units_sold,
          SUM(oi.price * oi.quantity)::float as revenue
        FROM "Product" p
        JOIN "OrderItem" oi ON p.id = oi."productId"
        JOIN "Order" o ON oi."orderId" = o.id
        WHERE p."vendorId" = ${userId}
          AND o."createdAt" >= ${dateRange.startDate}
          AND o."createdAt" <= ${dateRange.endDate}
          AND o.status IN ('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED')
        GROUP BY p.id, p.name, p.price
        ORDER BY units_sold DESC
        LIMIT 10
      `,

      // Order statistics
      prisma.$queryRaw`
        SELECT 
          o.status,
          COUNT(*)::int as count
        FROM "Order" o
        JOIN "OrderItem" oi ON o.id = oi."orderId"
        JOIN "Product" p ON oi."productId" = p.id
        WHERE p."vendorId" = ${userId}
          AND o."createdAt" >= ${dateRange.startDate}
          AND o."createdAt" <= ${dateRange.endDate}
        GROUP BY o.status
      `,
    ])

    return {
      summary: {
        totalTransactions: salesStats._count,
        totalRevenue: salesStats._sum.vendorAmount || 0,
        totalFeesPaid: salesStats._sum.platformFee || 0,
        grossSales: salesStats._sum.amount || 0,
      },
      revenueTrend,
      topProducts,
      orderStatusBreakdown: orderStats,
    }
  } catch (error) {
    console.error('Error fetching vendor analytics:', error)
    return null
  }
}

async function getAdminAnalytics(dateRange: { startDate: Date; endDate: Date }) {
  try {
    const [platformStats, userGrowth, revenueStats, topVendors] = await Promise.all([
      // Platform statistics
      Promise.all([
        prisma.user.count(),
        prisma.product.count({ where: { isActive: true } }),
        prisma.order.count({
          where: {
            createdAt: {
              gte: dateRange.startDate,
              lte: dateRange.endDate,
            },
          },
        }),
        prisma.transaction.aggregate({
          where: {
            createdAt: {
              gte: dateRange.startDate,
              lte: dateRange.endDate,
            },
            status: 'COMPLETED',
          },
          _sum: { platformFee: true },
        }),
      ]),

      // User growth trend
      prisma.$queryRaw`
        SELECT 
          DATE_TRUNC('month', "createdAt") as month,
          role,
          COUNT(*)::int as new_users
        FROM "User" 
        WHERE "createdAt" >= ${dateRange.startDate}
          AND "createdAt" <= ${dateRange.endDate}
        GROUP BY DATE_TRUNC('month', "createdAt"), role
        ORDER BY month DESC
      `,

      // Revenue statistics
      prisma.transaction.aggregate({
        where: {
          createdAt: {
            gte: dateRange.startDate,
            lte: dateRange.endDate,
          },
          status: 'COMPLETED',
        },
        _sum: {
          amount: true,
          platformFee: true,
          vendorAmount: true,
        },
        _count: true,
      }),

      // Top vendors by revenue
      prisma.$queryRaw`
        SELECT 
          u.id,
          u.name,
          u.email,
          COUNT(t.*)::int as transactions,
          SUM(t."vendorAmount")::float as revenue,
          SUM(t."platformFee")::float as fees_generated
        FROM "User" u
        JOIN "Transaction" t ON u.id = t."vendorId"
        WHERE t."createdAt" >= ${dateRange.startDate}
          AND t."createdAt" <= ${dateRange.endDate}
          AND t.status = 'COMPLETED'
        GROUP BY u.id, u.name, u.email
        ORDER BY revenue DESC
        LIMIT 10
      `,
    ])

    const [totalUsers, totalProducts, totalOrders, platformRevenue] = platformStats

    return {
      summary: {
        totalUsers,
        totalProducts,
        totalOrders,
        platformRevenue: platformRevenue._sum.platformFee || 0,
        totalTransactions: revenueStats._count,
        totalGMV: revenueStats._sum.amount || 0, // Gross Merchandise Value
      },
      userGrowth,
      revenueStats: {
        totalRevenue: revenueStats._sum.amount || 0,
        platformFees: revenueStats._sum.platformFee || 0,
        vendorPayouts: revenueStats._sum.vendorAmount || 0,
      },
      topVendors,
    }
  } catch (error) {
    console.error('Error fetching admin analytics:', error)
    return null
  }
}

