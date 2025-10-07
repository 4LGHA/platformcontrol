import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import crypto from 'crypto';

// GET /api/webhooks/deliveries/[id] - Get specific webhook delivery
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
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    }

    const delivery = await prisma.webhookDelivery.findFirst({
      where,
      include: {
        webhook: {
          select: {
            id: true,
            url: true,
            events: true,
            secret: session.user.role === 'ADMIN',
            headers: true,
            retryAttempts: true,
            timeout: true,
            vendor: {
              select: {
                id: true,
                businessName: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!delivery) {
      return NextResponse.json({ error: 'Webhook delivery not found or access denied' }, { status: 404 });
    }

    // Calculate delivery duration if completed
    let duration = null;
    if (delivery.deliveredAt) {
      duration = delivery.deliveredAt.getTime() - delivery.createdAt.getTime();
    }

    return NextResponse.json({
      delivery: {
        ...delivery,
        duration,
      },
    });

  } catch (error) {
    console.error('Error fetching webhook delivery:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/webhooks/deliveries/[id] - Retry specific webhook delivery
export async function POST(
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
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    }

    const delivery = await prisma.webhookDelivery.findFirst({
      where,
      include: {
        webhook: true,
      },
    });

    if (!delivery) {
      return NextResponse.json({ error: 'Webhook delivery not found or access denied' }, { status: 404 });
    }

    if (delivery.status === 'DELIVERED') {
      return NextResponse.json({ error: 'Cannot retry successful delivery' }, { status: 400 });
    }

    if (delivery.webhook.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Cannot retry delivery for inactive webhook' }, { status: 400 });
    }

    if (delivery.attempts >= delivery.webhook.retryAttempts) {
      return NextResponse.json({ 
        error: `Maximum retry attempts (${delivery.webhook.retryAttempts}) exceeded` 
      }, { status: 400 });
    }

    // Update delivery status to pending
    await prisma.webhookDelivery.update({
      where: { id: params.id },
      data: {
        status: 'PENDING',
        responseCode: null,
        responseBody: null,
      },
    });

    // Simulate webhook delivery retry (in production, this would be queued)
    setTimeout(async () => {
      try {
        const signature = crypto
          .createHmac('sha256', delivery.webhook.secret)
          .update(JSON.stringify(delivery.payload))
          .digest('hex');

        const headers = {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': `sha256=${signature}`,
          'X-Webhook-Event': delivery.event,
          'X-Webhook-Delivery': delivery.id,
          'X-Webhook-Retry': 'true',
          ...delivery.webhook.headers,
        };

        const response = await fetch(delivery.webhook.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(delivery.payload),
          signal: AbortSignal.timeout(delivery.webhook.timeout),
        });

        const responseBody = await response.text();

        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: response.ok ? 'DELIVERED' : 'FAILED',
            responseCode: response.status,
            responseBody,
            attempts: delivery.attempts + 1,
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
            attempts: delivery.attempts + 1,
          },
        });
      }
    }, 100);

    return NextResponse.json({
      message: 'Webhook delivery retry initiated',
      delivery: {
        id: delivery.id,
        status: 'PENDING',
        attempts: delivery.attempts,
        maxAttempts: delivery.webhook.retryAttempts,
      },
    });

  } catch (error) {
    console.error('Error retrying webhook delivery:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/webhooks/deliveries/[id] - Delete specific webhook delivery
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
      where.webhook = {
        vendorId: session.user.vendorId,
      };
    } else if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin or vendor access required' }, { status: 403 });
    }

    // Check if delivery exists
    const delivery = await prisma.webhookDelivery.findFirst({
      where,
    });

    if (!delivery) {
      return NextResponse.json({ error: 'Webhook delivery not found or access denied' }, { status: 404 });
    }

    // Prevent deletion of pending deliveries
    if (delivery.status === 'PENDING') {
      return NextResponse.json({ 
        error: 'Cannot delete pending delivery. Wait for completion or cancel first.' 
      }, { status: 400 });
    }

    await prisma.webhookDelivery.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      message: 'Webhook delivery deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting webhook delivery:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}