import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const analyticsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  period: z.enum(['day', 'week', 'month', 'quarter', 'year']).default('month'),
  vendorId: z.string().optional(),
  categoryId: z.string().optional(),
  metrics: z.array(z.enum([
    'revenue',
    'orders',
    'products',
    'customers',
    'vendors',
    'inventory',
    'payments',
    'subscriptions'
  ])).optional(),
});

// GET /api/analytics/business - Get business analytics
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check permissions - only admin and finance can access business analytics
    if (!['ADMIN', 'FINANCE'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = analyticsQuerySchema.parse(Object.fromEntries(searchParams));

    // Set default date range if not provided
    const endDate = query.endDate ? new Date(query.endDate) : new Date();
    const startDate = query.startDate ? new Date(query.startDate) : new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000); // 30 days ago

    // Build base where clause for date filtering
    const dateFilter = {
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    };

    // Get all metrics if none specified
    const metricsToFetch = query.metrics || ['revenue', 'orders', 'products', 'customers', 'vendors', 'inventory', 'payments', 'subscriptions'];

    const analytics: any = {
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        period: query.period,
      },
    };

    // Revenue Analytics
    if (metricsToFetch.includes('revenue')) {
      const revenueData = await prisma.transaction.aggregate({
        where: {
          ...dateFilter,
          status: 'COMPLETED',
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
        _sum: {
          amount: true,
          platformFee: true,
          vendorAmount: true,
        },
        _count: {
          _all: true,
        },
      });

      // Revenue by period
      const revenueByPeriod = await prisma.$queryRaw`
        SELECT 
          DATE_TRUNC(${query.period}, "createdAt") as period,
          SUM("amount") as total_revenue,
          SUM("platformFee") as platform_revenue,
          SUM("vendorAmount") as vendor_revenue,
          COUNT(*) as transaction_count
        FROM "Transaction"
        WHERE "createdAt" >= ${startDate} 
          AND "createdAt" <= ${endDate}
          AND "status" = 'COMPLETED'
          ${query.vendorId ? `AND "vendorId" = '${query.vendorId}'` : ''}
        GROUP BY DATE_TRUNC(${query.period}, "createdAt")
        ORDER BY period ASC
      `;

      analytics.revenue = {
        total: revenueData._sum.amount || 0,
        platformFee: revenueData._sum.platformFee || 0,
        vendorAmount: revenueData._sum.vendorAmount || 0,
        transactionCount: revenueData._count._all,
        byPeriod: revenueByPeriod,
      };
    }

    // Orders Analytics
    if (metricsToFetch.includes('orders')) {
      const ordersData = await prisma.order.groupBy({
        by: ['status'],
        where: {
          ...dateFilter,
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
        _count: {
          _all: true,
        },
        _sum: {
          total: true,
        },
      });

      const ordersByPeriod = await prisma.$queryRaw`
        SELECT 
          DATE_TRUNC(${query.period}, "createdAt") as period,
          COUNT(*) as order_count,
          SUM("total") as total_value,
          COUNT(CASE WHEN "status" = 'COMPLETED' THEN 1 END) as completed_orders,
          COUNT(CASE WHEN "status" = 'CANCELED' THEN 1 END) as canceled_orders
        FROM "Order"
        WHERE "createdAt" >= ${startDate} 
          AND "createdAt" <= ${endDate}
          ${query.vendorId ? `AND "vendorId" = '${query.vendorId}'` : ''}
        GROUP BY DATE_TRUNC(${query.period}, "createdAt")
        ORDER BY period ASC
      `;

      analytics.orders = {
        byStatus: ordersData.reduce((acc, item) => {
          acc[item.status] = {
            count: item._count._all,
            value: item._sum.total || 0,
          };
          return acc;
        }, {} as Record<string, any>),
        byPeriod: ordersByPeriod,
        total: ordersData.reduce((sum, item) => sum + item._count._all, 0),
        totalValue: ordersData.reduce((sum, item) => sum + (item._sum.total || 0), 0),
      };
    }

    // Products Analytics
    if (metricsToFetch.includes('products')) {
      const productsData = await prisma.product.groupBy({
        by: ['status'],
        where: {
          ...(query.vendorId && { vendorId: query.vendorId }),
          ...(query.categoryId && { categoryId: query.categoryId }),
        },
        _count: {
          _all: true,
        },
      });

      const lowStockProducts = await prisma.product.count({
        where: {
          quantity: {
            lte: prisma.product.fields.lowStockThreshold,
          },
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
      });

      const outOfStockProducts = await prisma.product.count({
        where: {
          quantity: 0,
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
      });

      analytics.products = {
        byStatus: productsData.reduce((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {} as Record<string, number>),
        total: productsData.reduce((sum, item) => sum + item._count._all, 0),
        lowStock: lowStockProducts,
        outOfStock: outOfStockProducts,
      };
    }

    // Customers Analytics
    if (metricsToFetch.includes('customers')) {
      const customersData = await prisma.user.count({
        where: {
          role: 'CUSTOMER',
          createdAt: dateFilter.createdAt,
        },
      });

      const customersByPeriod = await prisma.$queryRaw`
        SELECT 
          DATE_TRUNC(${query.period}, "createdAt") as period,
          COUNT(*) as new_customers
        FROM "User"
        WHERE "createdAt" >= ${startDate} 
          AND "createdAt" <= ${endDate}
          AND "role" = 'CUSTOMER'
        GROUP BY DATE_TRUNC(${query.period}, "createdAt")
        ORDER BY period ASC
      `;

      const topCustomers = await prisma.user.findMany({
        where: {
          role: 'CUSTOMER',
          orders: {
            some: {
              createdAt: dateFilter.createdAt,
            },
          },
        },
        include: {
          _count: {
            select: {
              orders: true,
            },
          },
          orders: {
            where: {
              createdAt: dateFilter.createdAt,
            },
            select: {
              total: true,
            },
          },
        },
        take: 10,
      });

      analytics.customers = {
        newCustomers: customersData,
        byPeriod: customersByPeriod,
        topCustomers: topCustomers.map(customer => ({
          id: customer.id,
          name: customer.name,
          email: customer.email,
          orderCount: customer._count.orders,
          totalSpent: customer.orders.reduce((sum, order) => sum + order.total, 0),
        })),
      };
    }

    // Vendors Analytics
    if (metricsToFetch.includes('vendors')) {
      const vendorsData = await prisma.vendorProfile.groupBy({
        by: ['status'],
        _count: {
          _all: true,
        },
      });

      const topVendors = await prisma.user.findMany({
        where: {
          role: 'VENDOR',
          orders: {
            some: {
              createdAt: dateFilter.createdAt,
            },
          },
        },
        include: {
          vendorProfile: true,
          _count: {
            select: {
              products: true,
              orders: true,
            },
          },
          orders: {
            where: {
              createdAt: dateFilter.createdAt,
            },
            select: {
              total: true,
            },
          },
        },
        take: 10,
      });

      analytics.vendors = {
        byStatus: vendorsData.reduce((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {} as Record<string, number>),
        total: vendorsData.reduce((sum, item) => sum + item._count._all, 0),
        topVendors: topVendors.map(vendor => ({
          id: vendor.id,
          name: vendor.name,
          businessName: vendor.vendorProfile?.businessName,
          productCount: vendor._count.products,
          orderCount: vendor._count.orders,
          totalRevenue: vendor.orders.reduce((sum, order) => sum + order.total, 0),
        })),
      };
    }

    // Inventory Analytics
    if (metricsToFetch.includes('inventory')) {
      const inventoryValue = await prisma.product.aggregate({
        _sum: {
          quantity: true,
        },
        _count: {
          _all: true,
        },
        where: {
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
      });

      const inventoryByCategory = await prisma.product.groupBy({
        by: ['categoryId'],
        _sum: {
          quantity: true,
        },
        _count: {
          _all: true,
        },
        where: {
          ...(query.vendorId && { vendorId: query.vendorId }),
        },
      });

      analytics.inventory = {
        totalProducts: inventoryValue._count._all,
        totalQuantity: inventoryValue._sum.quantity || 0,
        byCategory: inventoryByCategory,
      };
    }

    // Payments Analytics
    if (metricsToFetch.includes('payments')) {
      const paymentsData = await prisma.payment.groupBy({
        by: ['status'],
        where: dateFilter,
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      });

      analytics.payments = {
        byStatus: paymentsData.reduce((acc, item) => {
          acc[item.status] = {
            count: item._count._all,
            amount: item._sum.amount || 0,
          };
          return acc;
        }, {} as Record<string, any>),
      };
    }

    // Subscriptions Analytics
    if (metricsToFetch.includes('subscriptions')) {
      const subscriptionsData = await prisma.subscription.groupBy({
        by: ['status'],
        _count: {
          _all: true,
        },
      });

      const subscriptionRevenue = await prisma.subscription.aggregate({
        where: {
          status: 'ACTIVE',
        },
        _count: {
          _all: true,
        },
      });

      analytics.subscriptions = {
        byStatus: subscriptionsData.reduce((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {} as Record<string, number>),
        activeSubscriptions: subscriptionRevenue._count._all,
      };
    }

    return NextResponse.json({
      analytics,
      generatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error fetching business analytics:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}