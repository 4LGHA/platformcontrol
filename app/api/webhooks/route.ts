import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import crypto from 'crypto';

// Validation schemas
const webhookQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'FAILED']).optional(),
  event: z.string().optional(),
  vendorId: z.string().optional(),
  page: z.string().optional().transform(val => val ? parseInt(val) : 1),
  limit: z.string().optional().transform(val => val ? parseInt(val) : 20),
});

const createWebhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string()).min(1),
  description: z.string().max(500).optional(),
  secret: z.string().optional(),
  headers: z.record(z.string()).optional(),
  retryAttempts: z.number().min(0).max(10).optional().default(3),
  timeout: z.number().min(1000).max(30000).optional().default(10000),
  isActive: z.boolean().optional().default(true),
});

const updateWebhookSchema = z.object({
  url: z.string().url().optional(),
  events: z.array(z.string()).min(1).optional(),
  description: z.string().max(500).optional(),
  secret: z.string().optional(),
  headers: z.record(z.string()).optional(),
  retryAttempts: z.number().min(0).max(10).optional(),
  timeout: z.number().min(1000).max(30000).optional(),
  isActive: z.boolean().optional(),
});

// Available webhook events
const WEBHOOK_EVENTS = [
  'order.created',
  'order.updated',
  'order.cancelled',
  'order.completed',
  'payment.succeeded',
  'payment.failed',
  'product.created',
  'product.updated',
  'product.deleted',
  'inventory.low_stock',
  'inventory.out_of_stock',
  'user.created',
  'user.updated',
  'subscription.created',
  'subscription.updated',
  'subscription.cancelled',
  'payout.created',
  'payout.completed',
  'payout.failed',
];

// GET /api/webhooks - List webhooks
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = webhookQuerySchema.parse(Object.fromEntries(searchParams));

    const where: any = {};

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    } else if (query.vendorId && ['ADMIN', 'FINANCE'].includes(session.user.role)) {
      where.vendorId = query.vendorId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.event) {
      where.events = {
        has: query.event,
      };
    }

    const skip = (query.page - 1) * query.limit;

    const [webhooks, totalCount] = await Promise.all([
      prisma.webhook.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        include: {
          vendor: {
            select: {
              id: true,
              businessName: true,
              email: true,
            },
          },
          deliveries: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              event: true,
              status: true,
              responseCode: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.webhook.count({ where }),
    ]);

    // Get webhook statistics
    const stats = await prisma.webhook.groupBy({
      by: ['status'],
      where: session.user.role === 'VENDOR' ? { vendorId: session.user.vendorId } : {},
      _count: {
        id: true,
      },
    });

    const webhookStats = stats.reduce((acc, stat) => {
      acc[stat.status] = stat._count.id;
      return acc;
    }, {} as Record<string, number>);

    return NextResponse.json({
      webhooks,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: totalCount,
        pages: Math.ceil(totalCount / query.limit),
      },
      stats: webhookStats,
      availableEvents: WEBHOOK_EVENTS,
    });

  } catch (error) {
    console.error('Error fetching webhooks:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/webhooks - Create new webhook
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const data = createWebhookSchema.parse(body);

    // Validate events
    const invalidEvents = data.events.filter(event => !WEBHOOK_EVENTS.includes(event));
    if (invalidEvents.length > 0) {
      return NextResponse.json({ 
        error: 'Invalid webhook events', 
        invalidEvents,
        availableEvents: WEBHOOK_EVENTS,
      }, { status: 400 });
    }

    // Generate secret if not provided
    const secret = data.secret || crypto.randomBytes(32).toString('hex');

    // Determine vendor ID
    let vendorId = null;
    if (session.user.role === 'VENDOR') {
      vendorId = session.user.vendorId;
    } else if (session.user.role === 'ADMIN' && body.vendorId) {
      // Admin can create webhooks for specific vendors
      vendorId = body.vendorId;
    }

    const webhook = await prisma.webhook.create({
      data: {
        url: data.url,
        events: data.events,
        description: data.description,
        secret,
        headers: data.headers || {},
        retryAttempts: data.retryAttempts,
        timeout: data.timeout,
        status: data.isActive ? 'ACTIVE' : 'INACTIVE',
        vendorId,
      },
      include: {
        vendor: {
          select: {
            id: true,
            businessName: true,
            email: true,
          },
        },
      },
    });

    return NextResponse.json({
      webhook: {
        ...webhook,
        secret: '***hidden***', // Don't expose secret in response
      },
      message: 'Webhook created successfully',
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating webhook:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/webhooks - Bulk update webhooks
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { webhookIds, updates } = body;

    if (!Array.isArray(webhookIds) || webhookIds.length === 0) {
      return NextResponse.json({ error: 'Webhook IDs are required' }, { status: 400 });
    }

    const data = updateWebhookSchema.parse(updates);

    // Validate events if provided
    if (data.events) {
      const invalidEvents = data.events.filter(event => !WEBHOOK_EVENTS.includes(event));
      if (invalidEvents.length > 0) {
        return NextResponse.json({ 
          error: 'Invalid webhook events', 
          invalidEvents,
          availableEvents: WEBHOOK_EVENTS,
        }, { status: 400 });
      }
    }

    const where: any = { id: { in: webhookIds } };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    const updateData: any = {
      updatedAt: new Date(),
    };

    if (data.url !== undefined) updateData.url = data.url;
    if (data.events !== undefined) updateData.events = data.events;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.secret !== undefined) updateData.secret = data.secret;
    if (data.headers !== undefined) updateData.headers = data.headers;
    if (data.retryAttempts !== undefined) updateData.retryAttempts = data.retryAttempts;
    if (data.timeout !== undefined) updateData.timeout = data.timeout;
    if (data.isActive !== undefined) updateData.status = data.isActive ? 'ACTIVE' : 'INACTIVE';

    const result = await prisma.webhook.updateMany({
      where,
      data: updateData,
    });

    return NextResponse.json({
      message: `${result.count} webhooks updated successfully`,
      updatedCount: result.count,
    });

  } catch (error) {
    console.error('Error updating webhooks:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/webhooks - Bulk delete webhooks
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { webhookIds } = body;

    if (!Array.isArray(webhookIds) || webhookIds.length === 0) {
      return NextResponse.json({ error: 'Webhook IDs are required' }, { status: 400 });
    }

    const where: any = { id: { in: webhookIds } };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    // Delete associated deliveries first
    await prisma.webhookDelivery.deleteMany({
      where: { webhookId: { in: webhookIds } },
    });

    const result = await prisma.webhook.deleteMany({
      where,
    });

    return NextResponse.json({
      message: `${result.count} webhooks deleted successfully`,
      deletedCount: result.count,
    });

  } catch (error) {
    console.error('Error deleting webhooks:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}