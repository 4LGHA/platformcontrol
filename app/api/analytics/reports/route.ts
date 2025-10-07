import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const reportQuerySchema = z.object({
  type: z.enum(['sales', 'inventory', 'customers', 'vendors', 'financial', 'products']),
  format: z.enum(['json', 'csv']).default('json'),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  vendorId: z.string().optional(),
  categoryId: z.string().optional(),
  status: z.string().optional(),
  groupBy: z.enum(['day', 'week', 'month', 'quarter', 'year']).optional(),
  includeDetails: z.boolean().default(false),
});

// Helper function to convert data to CSV
function convertToCSV(data: any[], headers: string[]): string {
  const csvHeaders = headers.join(',');
  const csvRows = data.map(row => 
    headers.map(header => {
      const value = row[header];
      // Handle nested objects and arrays
      if (typeof value === 'object' && value !== null) {
        return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
      }
      // Escape quotes in strings
      if (typeof value === 'string') {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value || '';
    }).join(',')
  );
  return [csvHeaders, ...csvRows].join('\n');
}

// GET /api/analytics/reports - Generate business reports
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check permissions
    if (!['ADMIN', 'FINANCE', 'VENDOR'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = reportQuerySchema.parse(Object.fromEntries(searchParams));

    const startDate = new Date(query.startDate);
    const endDate = new Date(query.endDate);

    // Vendor can only access their own data
    const vendorId = session.user.role === 'VENDOR' ? session.user.id : query.vendorId;

    let reportData: any = {};
    let csvHeaders: string[] = [];

    switch (query.type) {
      case 'sales':
        if (query.groupBy) {
          // Grouped sales report
          const salesByPeriod = await prisma.$queryRaw`
            SELECT 
              DATE_TRUNC(${query.groupBy}, o."createdAt") as period,
              COUNT(o.id) as order_count,
              SUM(o.total) as total_sales,
              AVG(o.total) as average_order_value,
              COUNT(DISTINCT o."customerId") as unique_customers,
              COUNT(CASE WHEN o.status = 'COMPLETED' THEN 1 END) as completed_orders,
              COUNT(CASE WHEN o.status = 'CANCELED' THEN 1 END) as canceled_orders
            FROM "Order" o
            WHERE o."createdAt" >= ${startDate} 
              AND o."createdAt" <= ${endDate}
              ${vendorId ? `AND o."vendorId" = '${vendorId}'` : ''}
            GROUP BY DATE_TRUNC(${query.groupBy}, o."createdAt")
            ORDER BY period ASC
          `;

          reportData = { salesByPeriod };
          csvHeaders = ['period', 'order_count', 'total_sales', 'average_order_value', 'unique_customers', 'completed_orders', 'canceled_orders'];
        } else {
          // Detailed sales report
          const salesData = await prisma.order.findMany({
            where: {
              createdAt: { gte: startDate, lte: endDate },
              ...(vendorId && { vendorId }),
              ...(query.status && { status: query.status as any }),
            },
            include: {
              customer: { select: { name: true, email: true } },
              vendor: { select: { name: true } },
              items: query.includeDetails ? {
                include: {
                  product: { select: { name: true, sku: true } },
                },
              } : false,
            },
            orderBy: { createdAt: 'desc' },
          });

          reportData = { sales: salesData };
          csvHeaders = ['id', 'customerName', 'customerEmail', 'vendorName', 'total', 'status', 'createdAt', 'updatedAt'];
        }
        break;

      case 'inventory':
        const inventoryData = await prisma.product.findMany({
          where: {
            ...(vendorId && { vendorId }),
            ...(query.categoryId && { categoryId: query.categoryId }),
          },
          include: {
            category: { select: { name: true } },
            vendor: { select: { name: true } },
            variants: query.includeDetails,
          },
          orderBy: { createdAt: 'desc' },
        });

        reportData = { inventory: inventoryData };
        csvHeaders = ['id', 'name', 'sku', 'quantity', 'price', 'lowStockThreshold', 'categoryName', 'vendorName', 'status', 'createdAt'];
        break;

      case 'customers':
        if (session.user.role === 'VENDOR') {
          // Vendor can only see their customers
          const customerData = await prisma.user.findMany({
            where: {
              role: 'CUSTOMER',
              orders: {
                some: {
                  vendorId,
                  createdAt: { gte: startDate, lte: endDate },
                },
              },
            },
            include: {
              _count: {
                select: {
                  orders: {
                    where: {
                      vendorId,
                      createdAt: { gte: startDate, lte: endDate },
                    },
                  },
                },
              },
              orders: {
                where: {
                  vendorId,
                  createdAt: { gte: startDate, lte: endDate },
                },
                select: { total: true },
              },
            },
          });

          reportData = { 
            customers: customerData.map(customer => ({
              ...customer,
              orderCount: customer._count.orders,
              totalSpent: customer.orders.reduce((sum, order) => sum + order.total, 0),
            }))
          };
        } else {
          // Admin/Finance can see all customers
          const customerData = await prisma.user.findMany({
            where: {
              role: 'CUSTOMER',
              createdAt: { gte: startDate, lte: endDate },
            },
            include: {
              _count: { select: { orders: true } },
              orders: { select: { total: true } },
            },
          });

          reportData = { 
            customers: customerData.map(customer => ({
              ...customer,
              orderCount: customer._count.orders,
              totalSpent: customer.orders.reduce((sum, order) => sum + order.total, 0),
            }))
          };
        }

        csvHeaders = ['id', 'name', 'email', 'orderCount', 'totalSpent', 'createdAt'];
        break;

      case 'vendors':
        if (session.user.role !== 'ADMIN' && session.user.role !== 'FINANCE') {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        const vendorData = await prisma.user.findMany({
          where: {
            role: 'VENDOR',
            createdAt: { gte: startDate, lte: endDate },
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
                createdAt: { gte: startDate, lte: endDate },
              },
              select: { total: true },
            },
          },
        });

        reportData = { 
          vendors: vendorData.map(vendor => ({
            ...vendor,
            businessName: vendor.vendorProfile?.businessName,
            businessType: vendor.vendorProfile?.businessType,
            status: vendor.vendorProfile?.status,
            productCount: vendor._count.products,
            orderCount: vendor._count.orders,
            totalRevenue: vendor.orders.reduce((sum, order) => sum + order.total, 0),
          }))
        };

        csvHeaders = ['id', 'name', 'email', 'businessName', 'businessType', 'status', 'productCount', 'orderCount', 'totalRevenue', 'createdAt'];
        break;

      case 'financial':
        if (session.user.role !== 'ADMIN' && session.user.role !== 'FINANCE') {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        const financialData = await prisma.transaction.findMany({
          where: {
            createdAt: { gte: startDate, lte: endDate },
            ...(vendorId && { vendorId }),
          },
          include: {
            vendor: { select: { name: true } },
            order: { select: { id: true, total: true } },
          },
          orderBy: { createdAt: 'desc' },
        });

        reportData = { transactions: financialData };
        csvHeaders = ['id', 'orderId', 'vendorName', 'amount', 'platformFee', 'vendorAmount', 'status', 'stripeTransactionId', 'createdAt'];
        break;

      case 'products':
        const productData = await prisma.product.findMany({
          where: {
            createdAt: { gte: startDate, lte: endDate },
            ...(vendorId && { vendorId }),
            ...(query.categoryId && { categoryId: query.categoryId }),
          },
          include: {
            category: { select: { name: true } },
            vendor: { select: { name: true } },
            _count: {
              select: {
                orderItems: {
                  where: {
                    order: {
                      createdAt: { gte: startDate, lte: endDate },
                    },
                  },
                },
              },
            },
            orderItems: {
              where: {
                order: {
                  createdAt: { gte: startDate, lte: endDate },
                },
              },
              select: { quantity: true, price: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        reportData = { 
          products: productData.map(product => ({
            ...product,
            categoryName: product.category.name,
            vendorName: product.vendor.name,
            totalSold: product.orderItems.reduce((sum, item) => sum + item.quantity, 0),
            totalRevenue: product.orderItems.reduce((sum, item) => sum + (item.quantity * item.price), 0),
            orderCount: product._count.orderItems,
          }))
        };

        csvHeaders = ['id', 'name', 'sku', 'price', 'quantity', 'categoryName', 'vendorName', 'totalSold', 'totalRevenue', 'orderCount', 'status', 'createdAt'];
        break;

      default:
        return NextResponse.json({ error: 'Invalid report type' }, { status: 400 });
    }

    // Return CSV format if requested
    if (query.format === 'csv') {
      const dataArray = Object.values(reportData)[0] as any[];
      if (!Array.isArray(dataArray)) {
        return NextResponse.json({ error: 'CSV format not supported for this report type' }, { status: 400 });
      }

      const csv = convertToCSV(dataArray, csvHeaders);
      
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="${query.type}-report-${new Date().toISOString().split('T')[0]}.csv"`,
        },
      });
    }

    // Return JSON format
    return NextResponse.json({
      report: {
        type: query.type,
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        filters: {
          vendorId: query.vendorId,
          categoryId: query.categoryId,
          status: query.status,
        },
        data: reportData,
      },
      generatedAt: new Date().toISOString(),
      generatedBy: {
        userId: session.user.id,
        role: session.user.role,
      },
    });

  } catch (error) {
    console.error('Error generating report:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}