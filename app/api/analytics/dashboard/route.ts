import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const dashboardQuerySchema = z.object({
  role: z.enum(['ADMIN', 'VENDOR', 'CUSTOMER']).optional(),
  vendorId: z.string().optional(),
  period: z.enum(['today', 'week', 'month', 'quarter', 'year']).default('month'),
});

// GET /api/analytics/dashboard - Get dashboard analytics
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = dashboardQuerySchema.parse(Object.fromEntries(searchParams));

    // Determine user context
    const userRole = query.role || session.user.role;
    const vendorId = query.vendorId || (session.user.role === 'VENDOR' ? session.user.id : undefined);

    // Set date ranges based on period
    const now = new Date();
    let startDate: Date;
    let previousStartDate: Date;

    switch (query.period) {
      case 'today':
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        previousStartDate = new Date(startDate.getTime() - 24 * 60 * 60 * 1000);
        break;
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        previousStartDate = new Date(startDate.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'month':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        previousStartDate = new Date(startDate.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case 'quarter':
        startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        previousStartDate = new Date(startDate.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        previousStartDate = new Date(startDate.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        previousStartDate = new Date(startDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    const dashboard: any = {
      period: query.period,
      dateRange: {
        start: startDate.toISOString(),
        end: now.toISOString(),
      },
    };

    // Admin Dashboard
    if (userRole === 'ADMIN') {
      // Key metrics
      const [
        totalRevenue,
        previousRevenue,
        totalOrders,
        previousOrders,
        totalCustomers,
        totalVendors,
        activeSubscriptions,
      ] = await Promise.all([
        // Current period revenue
        prisma.transaction.aggregate({
          where: {
            createdAt: { gte: startDate, lte: now },
            status: 'COMPLETED',
          },
          _sum: { amount: true, platformFee: true },
          _count: { _all: true },
        }),
        // Previous period revenue for comparison
        prisma.transaction.aggregate({
          where: {
            createdAt: { gte: previousStartDate, lt: startDate },
            status: 'COMPLETED',
          },
          _sum: { amount: true },
        }),
        // Current period orders
        prisma.order.aggregate({
          where: {
            createdAt: { gte: startDate, lte: now },
          },
          _count: { _all: true },
          _sum: { total: true },
        }),
        // Previous period orders
        prisma.order.aggregate({
          where: {
            createdAt: { gte: previousStartDate, lt: startDate },
          },
          _count: { _all: true },
        }),
        // Total customers
        prisma.user.count({
          where: { role: 'CUSTOMER' },
        }),
        // Total vendors
        prisma.user.count({
          where: { role: 'VENDOR' },
        }),
        // Active subscriptions
        prisma.subscription.count({
          where: { status: 'ACTIVE' },
        }),
      ]);

      // Calculate growth rates
      const revenueGrowth = previousRevenue._sum.amount 
        ? ((totalRevenue._sum.amount || 0) - (previousRevenue._sum.amount || 0)) / (previousRevenue._sum.amount || 1) * 100
        : 0;

      const ordersGrowth = previousOrders._count._all
        ? ((totalOrders._count._all || 0) - (previousOrders._count._all || 0)) / (previousOrders._count._all || 1) * 100
        : 0;

      // Recent activities
      const recentOrders = await prisma.order.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { name: true, email: true } },
          vendor: { select: { name: true } },
        },
      });

      const recentVendors = await prisma.user.findMany({
        where: { role: 'VENDOR' },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          vendorProfile: { select: { businessName: true, status: true } },
        },
      });

      dashboard.metrics = {
        revenue: {
          current: totalRevenue._sum.amount || 0,
          platformFee: totalRevenue._sum.platformFee || 0,
          growth: revenueGrowth,
          transactionCount: totalRevenue._count._all,
        },
        orders: {
          current: totalOrders._count._all,
          growth: ordersGrowth,
          totalValue: totalOrders._sum.total || 0,
        },
        customers: {
          total: totalCustomers,
        },
        vendors: {
          total: totalVendors,
        },
        subscriptions: {
          active: activeSubscriptions,
        },
      };

      dashboard.recentActivity = {
        orders: recentOrders.map(order => ({
          id: order.id,
          customerName: order.customer.name,
          vendorName: order.vendor.name,
          total: order.total,
          status: order.status,
          createdAt: order.createdAt,
        })),
        vendors: recentVendors.map(vendor => ({
          id: vendor.id,
          name: vendor.name,
          businessName: vendor.vendorProfile?.businessName,
          status: vendor.vendorProfile?.status,
          createdAt: vendor.createdAt,
        })),
      };
    }

    // Vendor Dashboard
    else if (userRole === 'VENDOR' && vendorId) {
      const [
        vendorRevenue,
        previousVendorRevenue,
        vendorOrders,
        previousVendorOrders,
        productCount,
        lowStockCount,
      ] = await Promise.all([
        // Current period vendor revenue
        prisma.transaction.aggregate({
          where: {
            vendorId,
            createdAt: { gte: startDate, lte: now },
            status: 'COMPLETED',
          },
          _sum: { vendorAmount: true },
          _count: { _all: true },
        }),
        // Previous period vendor revenue
        prisma.transaction.aggregate({
          where: {
            vendorId,
            createdAt: { gte: previousStartDate, lt: startDate },
            status: 'COMPLETED',
          },
          _sum: { vendorAmount: true },
        }),
        // Current period vendor orders
        prisma.order.aggregate({
          where: {
            vendorId,
            createdAt: { gte: startDate, lte: now },
          },
          _count: { _all: true },
          _sum: { total: true },
        }),
        // Previous period vendor orders
        prisma.order.aggregate({
          where: {
            vendorId,
            createdAt: { gte: previousStartDate, lt: startDate },
          },
          _count: { _all: true },
        }),
        // Product count
        prisma.product.count({
          where: { vendorId },
        }),
        // Low stock products
        prisma.product.count({
          where: {
            vendorId,
            quantity: { lte: prisma.product.fields.lowStockThreshold },
          },
        }),
      ]);

      const revenueGrowth = previousVendorRevenue._sum.vendorAmount
        ? ((vendorRevenue._sum.vendorAmount || 0) - (previousVendorRevenue._sum.vendorAmount || 0)) / (previousVendorRevenue._sum.vendorAmount || 1) * 100
        : 0;

      const ordersGrowth = previousVendorOrders._count._all
        ? ((vendorOrders._count._all || 0) - (previousVendorOrders._count._all || 0)) / (previousVendorOrders._count._all || 1) * 100
        : 0;

      // Recent orders for vendor
      const recentOrders = await prisma.order.findMany({
        where: { vendorId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { name: true, email: true } },
        },
      });

      // Top products
      const topProducts = await prisma.orderItem.groupBy({
        by: ['productId'],
        where: {
          order: {
            vendorId,
            createdAt: { gte: startDate, lte: now },
          },
        },
        _sum: { quantity: true, price: true },
        _count: { _all: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      });

      const topProductsWithDetails = await prisma.product.findMany({
        where: {
          id: { in: topProducts.map(p => p.productId) },
        },
        select: { id: true, name: true, sku: true, images: true },
      });

      dashboard.metrics = {
        revenue: {
          current: vendorRevenue._sum.vendorAmount || 0,
          growth: revenueGrowth,
          transactionCount: vendorRevenue._count._all,
        },
        orders: {
          current: vendorOrders._count._all,
          growth: ordersGrowth,
          totalValue: vendorOrders._sum.total || 0,
        },
        products: {
          total: productCount,
          lowStock: lowStockCount,
        },
      };

      dashboard.recentActivity = {
        orders: recentOrders.map(order => ({
          id: order.id,
          customerName: order.customer.name,
          total: order.total,
          status: order.status,
          createdAt: order.createdAt,
        })),
        topProducts: topProducts.map(item => {
          const product = topProductsWithDetails.find(p => p.id === item.productId);
          return {
            id: item.productId,
            name: product?.name,
            sku: product?.sku,
            quantitySold: item._sum.quantity,
            revenue: item._sum.price,
            orderCount: item._count._all,
          };
        }),
      };
    }

    // Customer Dashboard
    else if (userRole === 'CUSTOMER') {
      const customerId = session.user.id;

      const [
        customerOrders,
        totalSpent,
        recentOrders,
        favoriteCategories,
      ] = await Promise.all([
        // Customer orders count
        prisma.order.count({
          where: { customerId },
        }),
        // Total amount spent
        prisma.order.aggregate({
          where: {
            customerId,
            status: 'COMPLETED',
          },
          _sum: { total: true },
        }),
        // Recent orders
        prisma.order.findMany({
          where: { customerId },
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            vendor: { select: { name: true } },
            items: {
              include: {
                product: { select: { name: true, images: true } },
              },
            },
          },
        }),
        // Favorite categories (most ordered from)
        prisma.orderItem.groupBy({
          by: ['productId'],
          where: {
            order: { customerId },
          },
          _count: { _all: true },
          orderBy: { _count: { _all: 'desc' } },
          take: 5,
        }),
      ]);

      dashboard.metrics = {
        orders: {
          total: customerOrders,
        },
        spending: {
          total: totalSpent._sum.total || 0,
        },
      };

      dashboard.recentActivity = {
        orders: recentOrders.map(order => ({
          id: order.id,
          vendorName: order.vendor.name,
          total: order.total,
          status: order.status,
          itemCount: order.items.length,
          createdAt: order.createdAt,
        })),
      };
    }

    return NextResponse.json({
      dashboard,
      generatedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error fetching dashboard analytics:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}