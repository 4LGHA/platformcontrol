import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const deliveriesQuerySchema = z.object({
  webhookId: z.string().optional(),
  event: z.string().optional(),
  status: z.enum(['PENDING', 'DELIVERED', 'FAILED']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.string().optional().transform(val => val ? parseInt(val) : 1),
  limit: z.string().optional().transform(val => val ? parseInt(val) : 50),
});

const retryDeliverySchema = z.object({
  deliveryIds: z.array(z.string()).min(1),
});

// GET /api/webhooks/deliveries - List webhook deliveries
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = deliveriesQuerySchema.parse(Object.fromEntries(searchParams));

    const where: any = {};

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    }

    if (query.webhookId) {
      where.webhookId = query.webhookId;
    }

    if (query.event) {
      where.event = query.event;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    const skip = (query.page - 1) * query.limit;

    const [deliveries, totalCount] = await Promise.all([
      prisma.webhookDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        include: {
          webhook: {
            select: {
              id: true,
              url: true,
              events: true,
              vendor: {
                select: {
                  id: true,
                  businessName: true,
                },
              },
            },
          },
        },
      }),
      prisma.webhookDelivery.count({ where }),
    ]);

    // Get delivery statistics
    const stats = await prisma.webhookDelivery.groupBy({
      by: ['status'],
      where: session.user.role === 'VENDOR' ? {
        webhook: {
          vendorId: session.user.vendorId,
        },
      } : {},
      _count: {
        id: true,
      },
    });

    const deliveryStats = stats.reduce((acc, stat) => {
      acc[stat.status] = stat._count.id;
      return acc;
    }, {} as Record<string, number>);

    // Get recent delivery trends (last 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const trends = await prisma.webhookDelivery.groupBy({
      by: ['status'],
      where: {
        createdAt: { gte: sevenDaysAgo },
        ...(session.user.role === 'VENDOR' ? {
          webhook: {
            vendorId: session.user.vendorId,
          },
        } : {}),
      },
      _count: {
        id: true,
      },
    });

    const recentTrends = trends.reduce((acc, trend) => {
      acc[trend.status] = trend._count.id;
      return acc;
    }, {} as Record<string, number>);

    return NextResponse.json({
      deliveries,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: totalCount,
        pages: Math.ceil(totalCount / query.limit),
      },
      stats: deliveryStats,
      recentTrends,
    });

  } catch (error) {
    console.error('Error fetching webhook deliveries:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/webhooks/deliveries - Retry failed deliveries
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const data = retryDeliverySchema.parse(body);

    const where: any = {
      id: { in: data.deliveryIds },
      status: 'FAILED',
    };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    }

    // Get failed deliveries to retry
    const deliveries = await prisma.webhookDelivery.findMany({
      where,
      include: {
        webhook: true,
      },
    });

    if (deliveries.length === 0) {
      return NextResponse.json({ error: 'No failed deliveries found to retry' }, { status: 404 });
    }

    // Update deliveries to pending status
    await prisma.webhookDelivery.updateMany({
      where: { id: { in: deliveries.map(d => d.id) } },
      data: {
        status: 'PENDING',
        responseCode: null,
        responseBody: null,
      },
    });

    // Queue deliveries for retry (simulate async processing)
    const retryResults = deliveries.map(delivery => ({
      id: delivery.id,
      webhookId: delivery.webhookId,
      event: delivery.event,
      status: 'PENDING',
    }));

    // Simulate retry processing
    setTimeout(async () => {
      for (const delivery of deliveries) {
        try {
          // In production, implement actual webhook delivery logic
          const success = Math.random() > 0.3; // 70% success rate for simulation
          
          await prisma.webhookDelivery.update({
            where: { id: delivery.id },
            data: {
              status: success ? 'DELIVERED' : 'FAILED',
              responseCode: success ? 200 : 500,
              responseBody: success ? 'OK' : 'Internal Server Error',
              attempts: delivery.attempts + 1,
              deliveredAt: success ? new Date() : null,
            },
          });
        } catch (error) {
          console.error(`Failed to retry delivery ${delivery.id}:`, error);
        }
      }
    }, 1000);

    return NextResponse.json({
      message: `${deliveries.length} deliveries queued for retry`,
      retriedDeliveries: retryResults,
    });

  } catch (error) {
    console.error('Error retrying webhook deliveries:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/webhooks/deliveries - Clean up old deliveries
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['ADMIN', 'VENDOR'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Admin or vendor access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const olderThan = searchParams.get('olderThan');
    const status = searchParams.get('status');

    if (!olderThan) {
      return NextResponse.json({ error: 'olderThan parameter is required' }, { status: 400 });
    }

    const where: any = {
      createdAt: {
        lt: new Date(olderThan),
      },
    };

    if (status) {
      where.status = status;
    }

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    }

    const deletedCount = await prisma.webhookDelivery.deleteMany({
      where,
    });

    return NextResponse.json({
      message: `${deletedCount.count} webhook deliveries deleted successfully`,
      deletedCount: deletedCount.count,
    });

  } catch (error) {
    console.error('Error deleting webhook deliveries:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}