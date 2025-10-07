import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import crypto from 'crypto';

// Validation schemas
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

const testWebhookSchema = z.object({
  event: z.string(),
  payload: z.record(z.any()).optional(),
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

// GET /api/webhooks/[id] - Get specific webhook
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const where: any = { id: params.id };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    const webhook = await prisma.webhook.findFirst({
      where,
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
          take: 20,
          select: {
            id: true,
            event: true,
            status: true,
            responseCode: true,
            responseBody: true,
            attempts: true,
            createdAt: true,
            deliveredAt: true,
          },
        },
      },
    });

    if (!webhook) {
      return NextResponse.json({ error: 'Webhook not found or access denied' }, { status: 404 });
    }

    // Calculate delivery statistics
    const deliveryStats = {
      total: webhook.deliveries.length,
      successful: webhook.deliveries.filter(d => d.status === 'DELIVERED').length,
      failed: webhook.deliveries.filter(d => d.status === 'FAILED').length,
      pending: webhook.deliveries.filter(d => d.status === 'PENDING').length,
    };

    return NextResponse.json({
      webhook: {
        ...webhook,
        secret: '***hidden***', // Don't expose secret
        deliveryStats,
      },
    });

  } catch (error) {
    console.error('Error fetching webhook:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/webhooks/[id] - Update specific webhook
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const data = updateWebhookSchema.parse(body);

    const where: any = { id: params.id };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    // Check if webhook exists
    const existingWebhook = await prisma.webhook.findFirst({
      where,
    });

    if (!existingWebhook) {
      return NextResponse.json({ error: 'Webhook not found or access denied' }, { status: 404 });
    }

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

    const updatedWebhook = await prisma.webhook.update({
      where: { id: params.id },
      data: updateData,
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
        ...updatedWebhook,
        secret: '***hidden***', // Don't expose secret
      },
      message: 'Webhook updated successfully',
    });

  } catch (error) {
    console.error('Error updating webhook:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/webhooks/[id] - Delete specific webhook
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const where: any = { id: params.id };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    // Check if webhook exists
    const webhook = await prisma.webhook.findFirst({
      where,
      include: {
        deliveries: true,
      },
    });

    if (!webhook) {
      return NextResponse.json({ error: 'Webhook not found or access denied' }, { status: 404 });
    }

    // Delete associated deliveries first
    await prisma.webhookDelivery.deleteMany({
      where: { webhookId: params.id },
    });

    // Delete the webhook
    await prisma.webhook.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      message: 'Webhook deleted successfully',
      deletedDeliveries: webhook.deliveries.length,
    });

  } catch (error) {
    console.error('Error deleting webhook:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/webhooks/[id] - Test webhook
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const data = testWebhookSchema.parse(body);

    const where: any = { id: params.id };

    // Role-based access control
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.vendorId;
    }

    const webhook = await prisma.webhook.findFirst({
      where,
    });

    if (!webhook) {
      return NextResponse.json({ error: 'Webhook not found or access denied' }, { status: 404 });
    }

    if (webhook.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Webhook is not active' }, { status: 400 });
    }

    // Validate event
    if (!WEBHOOK_EVENTS.includes(data.event)) {
      return NextResponse.json({ 
        error: 'Invalid webhook event',
        availableEvents: WEBHOOK_EVENTS,
      }, { status: 400 });
    }

    // Check if webhook is configured for this event
    if (!webhook.events.includes(data.event)) {
      return NextResponse.json({ 
        error: 'Webhook is not configured for this event',
        configuredEvents: webhook.events,
      }, { status: 400 });
    }

    // Create test payload
    const testPayload = data.payload || {
      id: `test_${Date.now()}`,
      event: data.event,
      timestamp: new Date().toISOString(),
      data: {
        test: true,
        message: 'This is a test webhook delivery',
      },
    };

    // Create webhook delivery record
    const delivery = await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event: data.event,
        payload: testPayload,
        status: 'PENDING',
        attempts: 0,
      },
    });

    // Simulate webhook delivery (in production, this would be queued)
    setTimeout(async () => {
      try {
        const signature = crypto
          .createHmac('sha256', webhook.secret)
          .update(JSON.stringify(testPayload))
          .digest('hex');

        const headers = {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': `sha256=${signature}`,
          'X-Webhook-Event': data.event,
          'X-Webhook-Delivery': delivery.id,
          ...webhook.headers,
        };

        const response = await fetch(webhook.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(testPayload),
          signal: AbortSignal.timeout(webhook.timeout),
        });

        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: response.ok ? 'DELIVERED' : 'FAILED',
            responseCode: response.status,
            responseBody: await response.text(),
            attempts: 1,
            deliveredAt: response.ok ? new Date() : null,
          },
        });

      } catch (error) {
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'FAILED',
            responseCode: 0,
            responseBody: error instanceof Error ? error.message : 'Unknown error',
            attempts: 1,
          },
        });
      }
    }, 100);

    return NextResponse.json({
      message: 'Test webhook delivery initiated',
      delivery: {
        id: delivery.id,
        event: data.event,
        status: 'PENDING',
      },
      testPayload,
    });

  } catch (error) {
    console.error('Error testing webhook:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}