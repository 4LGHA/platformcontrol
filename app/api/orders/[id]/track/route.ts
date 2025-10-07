import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/database';
import { z } from 'zod';

const trackingSchema = z.object({
  orderNumber: z.string().optional(),
  email: z.string().email().optional(),
});

// GET /api/orders/[id]/track - Track order by ID or order number + email
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { searchParams } = new URL(request.url);
    const query = trackingSchema.parse(Object.fromEntries(searchParams));

    let whereClause: any = {};

    // If ID is provided, use it directly
    if (params.id && params.id !== 'track') {
      whereClause.id = params.id;
    }
    // If order number and email are provided, use them for tracking
    else if (query.orderNumber && query.email) {
      whereClause = {
        orderNumber: query.orderNumber,
        user: {
          email: query.email
        }
      };
    } else {
      return NextResponse.json({ 
        error: 'Either order ID or order number with email is required' 
      }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: whereClause,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        createdAt: true,
        confirmedAt: true,
        shippedAt: true,
        deliveredAt: true,
        cancelledAt: true,
        trackingNumber: true,
        subtotal: true,
        tax: true,
        shippingCost: true,
        total: true,
        shippingAddress: true,
        estimatedDelivery: true,
        user: {
          select: {
            name: true,
            email: true,
          }
        },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            total: true,
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                thumbnail: true,
                vendor: {
                  select: {
                    id: true,
                    name: true,
                  }
                }
              }
            }
          }
        },
        shippingMethod: {
          select: {
            id: true,
            name: true,
            description: true,
            estimatedDays: true,
          }
        },
        transactions: {
          where: {
            type: 'STATUS_CHANGE'
          },
          select: {
            id: true,
            description: true,
            createdAt: true,
            metadata: true,
          },
          orderBy: {
            createdAt: 'asc'
          }
        }
      }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Create tracking timeline
    const timeline = [];

    // Order placed
    timeline.push({
      status: 'PENDING',
      title: 'Order Placed',
      description: 'Your order has been received and is being processed',
      timestamp: order.createdAt,
      completed: true,
    });

    // Order confirmed
    if (order.confirmedAt) {
      timeline.push({
        status: 'CONFIRMED',
        title: 'Order Confirmed',
        description: 'Your order has been confirmed and is being prepared',
        timestamp: order.confirmedAt,
        completed: true,
      });
    } else if (['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(order.status)) {
      timeline.push({
        status: 'CONFIRMED',
        title: 'Order Confirmed',
        description: 'Your order has been confirmed and is being prepared',
        timestamp: null,
        completed: false,
      });
    }

    // Order processing
    const processingTransaction = order.transactions.find(t => 
      t.metadata && JSON.parse(t.metadata).newStatus === 'PROCESSING'
    );
    
    if (processingTransaction) {
      timeline.push({
        status: 'PROCESSING',
        title: 'Order Processing',
        description: 'Your order is being prepared for shipment',
        timestamp: processingTransaction.createdAt,
        completed: true,
      });
    } else if (['PROCESSING', 'SHIPPED', 'DELIVERED'].includes(order.status)) {
      timeline.push({
        status: 'PROCESSING',
        title: 'Order Processing',
        description: 'Your order is being prepared for shipment',
        timestamp: null,
        completed: false,
      });
    }

    // Order shipped
    if (order.shippedAt) {
      timeline.push({
        status: 'SHIPPED',
        title: 'Order Shipped',
        description: order.trackingNumber 
          ? `Your order has been shipped. Tracking number: ${order.trackingNumber}`
          : 'Your order has been shipped',
        timestamp: order.shippedAt,
        completed: true,
      });
    } else if (['SHIPPED', 'DELIVERED'].includes(order.status)) {
      timeline.push({
        status: 'SHIPPED',
        title: 'Order Shipped',
        description: 'Your order will be shipped soon',
        timestamp: null,
        completed: false,
      });
    }

    // Order delivered
    if (order.deliveredAt) {
      timeline.push({
        status: 'DELIVERED',
        title: 'Order Delivered',
        description: 'Your order has been successfully delivered',
        timestamp: order.deliveredAt,
        completed: true,
      });
    } else if (order.status === 'DELIVERED') {
      timeline.push({
        status: 'DELIVERED',
        title: 'Order Delivered',
        description: 'Your order is out for delivery',
        timestamp: null,
        completed: false,
      });
    }

    // Order cancelled
    if (order.cancelledAt) {
      timeline.push({
        status: 'CANCELLED',
        title: 'Order Cancelled',
        description: 'Your order has been cancelled',
        timestamp: order.cancelledAt,
        completed: true,
      });
    }

    // Calculate estimated delivery
    let estimatedDelivery = order.estimatedDelivery;
    if (!estimatedDelivery && order.shippingMethod?.estimatedDays) {
      const baseDate = order.shippedAt || order.confirmedAt || order.createdAt;
      estimatedDelivery = new Date(baseDate);
      estimatedDelivery.setDate(estimatedDelivery.getDate() + order.shippingMethod.estimatedDays);
    }

    // Parse shipping address
    const shippingAddress = order.shippingAddress ? JSON.parse(order.shippingAddress) : null;

    // Prepare response
    const trackingInfo = {
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        createdAt: order.createdAt,
        trackingNumber: order.trackingNumber,
        estimatedDelivery,
        subtotal: order.subtotal,
        tax: order.tax,
        shippingCost: order.shippingCost,
        total: order.total,
        shippingAddress,
        customer: {
          name: order.user.name,
          email: order.user.email,
        },
        items: order.items,
        shippingMethod: order.shippingMethod,
      },
      timeline,
      currentStep: timeline.findIndex(step => step.status === order.status),
      totalSteps: timeline.length,
    };

    return NextResponse.json(trackingInfo);

  } catch (error) {
    console.error('Error tracking order:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid tracking parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/orders/[id]/track - Track order with order number and email
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const { orderNumber, email } = trackingSchema.parse(body);

    if (!orderNumber || !email) {
      return NextResponse.json({ 
        error: 'Order number and email are required' 
      }, { status: 400 });
    }

    // Redirect to GET with query parameters
    const trackingUrl = new URL(request.url);
    trackingUrl.searchParams.set('orderNumber', orderNumber);
    trackingUrl.searchParams.set('email', email);

    // Call the GET method internally
    const trackingRequest = new NextRequest(trackingUrl.toString(), {
      method: 'GET',
      headers: request.headers,
    });

    return await GET(trackingRequest, { params });

  } catch (error) {
    console.error('Error in POST tracking:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid tracking data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}