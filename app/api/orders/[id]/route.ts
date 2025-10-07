import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schema for updating orders
const updateOrderSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED']).optional(),
  trackingNumber: z.string().optional(),
  notes: z.string().optional(),
  shippingAddress: z.object({
    street: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    zipCode: z.string().min(1),
    country: z.string().min(1),
  }).optional(),
  billingAddress: z.object({
    street: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    zipCode: z.string().min(1),
    country: z.string().min(1),
  }).optional(),
});

// GET /api/orders/[id] - Get single order
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Build where clause based on user role
    let whereClause: any = { id: params.id };

    if (session.user.role === 'CUSTOMER') {
      whereClause.userId = session.user.id;
    } else if (session.user.role === 'VENDOR') {
      whereClause.items = {
        some: {
          product: {
            vendorId: session.user.id
          }
        }
      };
    }
    // ADMIN, LOGISTICS, FINANCE can access any order

    const order = await prisma.order.findFirst({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            profile: {
              select: {
                phone: true,
              }
            }
          }
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                description: true,
                thumbnail: true,
                images: true,
                vendor: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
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
            price: true,
            estimatedDays: true,
          }
        },
        payments: {
          select: {
            id: true,
            amount: true,
            status: true,
            method: true,
            transactionId: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        transactions: {
          select: {
            id: true,
            type: true,
            amount: true,
            status: true,
            description: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        _count: {
          select: {
            items: true,
            payments: true,
            transactions: true,
          }
        }
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Parse JSON fields
    const orderWithParsedAddresses = {
      ...order,
      shippingAddress: order.shippingAddress ? JSON.parse(order.shippingAddress) : null,
      billingAddress: order.billingAddress ? JSON.parse(order.billingAddress) : null,
    };

    return NextResponse.json(orderWithParsedAddresses);

  } catch (error) {
    console.error('Error fetching order:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/orders/[id] - Update order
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
    const data = updateOrderSchema.parse(body);

    // Check if order exists and user has permission
    let whereClause: any = { id: params.id };

    if (session.user.role === 'CUSTOMER') {
      whereClause.userId = session.user.id;
    } else if (session.user.role === 'VENDOR') {
      whereClause.items = {
        some: {
          product: {
            vendorId: session.user.id
          }
        }
      };
    }

    const existingOrder = await prisma.order.findFirst({
      where: whereClause,
      select: {
        id: true,
        status: true,
        userId: true,
        total: true,
        items: {
          select: {
            productId: true,
            quantity: true,
            product: {
              select: {
                vendorId: true
              }
            }
          }
        }
      }
    });

    if (!existingOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Validate status transitions based on user role
    if (data.status) {
      const currentStatus = existingOrder.status;
      const newStatus = data.status;

      // Define allowed status transitions by role
      const allowedTransitions: Record<string, string[]> = {
        CUSTOMER: [], // Customers cannot change status directly
        VENDOR: ['CONFIRMED', 'PROCESSING', 'SHIPPED'], // Vendors can process their orders
        ADMIN: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'],
        LOGISTICS: ['PROCESSING', 'SHIPPED', 'DELIVERED'],
        FINANCE: ['REFUNDED', 'CANCELLED']
      };

      // Special case: customers can cancel pending orders
      if (session.user.role === 'CUSTOMER' && currentStatus === 'PENDING' && newStatus === 'CANCELLED') {
        allowedTransitions.CUSTOMER = ['CANCELLED'];
      }

      const userAllowedStatuses = allowedTransitions[session.user.role] || [];
      
      if (!userAllowedStatuses.includes(newStatus)) {
        return NextResponse.json({ 
          error: `You don't have permission to change order status to ${newStatus}` 
        }, { status: 403 });
      }

      // Validate status transition logic
      const validTransitions: Record<string, string[]> = {
        PENDING: ['CONFIRMED', 'CANCELLED'],
        CONFIRMED: ['PROCESSING', 'CANCELLED'],
        PROCESSING: ['SHIPPED', 'CANCELLED'],
        SHIPPED: ['DELIVERED'],
        DELIVERED: ['REFUNDED'],
        CANCELLED: [], // Cannot change from cancelled
        REFUNDED: [], // Cannot change from refunded
      };

      const allowedNextStatuses = validTransitions[currentStatus] || [];
      
      if (!allowedNextStatuses.includes(newStatus)) {
        return NextResponse.json({ 
          error: `Cannot change order status from ${currentStatus} to ${newStatus}` 
        }, { status: 400 });
      }
    }

    // Prepare update data
    let updateData: any = {};

    if (data.status) {
      updateData.status = data.status;
      
      // Set timestamps for status changes
      if (data.status === 'CONFIRMED') {
        updateData.confirmedAt = new Date();
      } else if (data.status === 'SHIPPED') {
        updateData.shippedAt = new Date();
      } else if (data.status === 'DELIVERED') {
        updateData.deliveredAt = new Date();
      } else if (data.status === 'CANCELLED') {
        updateData.cancelledAt = new Date();
      }
    }

    if (data.trackingNumber !== undefined) {
      updateData.trackingNumber = data.trackingNumber;
    }

    if (data.notes !== undefined) {
      updateData.notes = data.notes;
    }

    if (data.shippingAddress) {
      updateData.shippingAddress = JSON.stringify(data.shippingAddress);
    }

    if (data.billingAddress) {
      updateData.billingAddress = JSON.stringify(data.billingAddress);
    }

    // Update order in transaction
    const updatedOrder = await prisma.$transaction(async (tx) => {
      // Update the order
      const order = await tx.order.update({
        where: { id: params.id },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            }
          },
          items: {
            include: {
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
              price: true,
              estimatedDays: true,
            }
          },
          payments: {
            select: {
              id: true,
              amount: true,
              status: true,
              method: true,
              createdAt: true,
            }
          }
        }
      });

      // If order is cancelled, restore product stock
      if (data.status === 'CANCELLED' && existingOrder.status !== 'CANCELLED') {
        for (const item of existingOrder.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: {
              stock: {
                increment: item.quantity
              }
            }
          });
        }
      }

      // Create transaction record for status changes
      if (data.status && data.status !== existingOrder.status) {
        await tx.transaction.create({
          data: {
            orderId: params.id,
            type: 'STATUS_CHANGE',
            amount: 0,
            status: 'COMPLETED',
            description: `Order status changed from ${existingOrder.status} to ${data.status}`,
            metadata: JSON.stringify({
              previousStatus: existingOrder.status,
              newStatus: data.status,
              changedBy: session.user.id,
              changedAt: new Date().toISOString()
            })
          }
        });
      }

      return order;
    });

    // Parse JSON fields for response
    const orderWithParsedAddresses = {
      ...updatedOrder,
      shippingAddress: updatedOrder.shippingAddress ? JSON.parse(updatedOrder.shippingAddress) : null,
      billingAddress: updatedOrder.billingAddress ? JSON.parse(updatedOrder.billingAddress) : null,
    };

    return NextResponse.json(orderWithParsedAddresses);

  } catch (error) {
    console.error('Error updating order:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid order data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/orders/[id] - Cancel order (soft delete)
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if order exists and user has permission
    let whereClause: any = { id: params.id };

    if (session.user.role === 'CUSTOMER') {
      whereClause.userId = session.user.id;
    } else if (session.user.role === 'VENDOR') {
      whereClause.items = {
        some: {
          product: {
            vendorId: session.user.id
          }
        }
      };
    }
    // ADMIN can cancel any order

    const existingOrder = await prisma.order.findFirst({
      where: whereClause,
      select: {
        id: true,
        status: true,
        orderNumber: true,
        items: {
          select: {
            productId: true,
            quantity: true,
          }
        }
      }
    });

    if (!existingOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Check if order can be cancelled
    const cancellableStatuses = ['PENDING', 'CONFIRMED'];
    if (!cancellableStatuses.includes(existingOrder.status)) {
      return NextResponse.json({ 
        error: `Cannot cancel order with status ${existingOrder.status}` 
      }, { status: 400 });
    }

    // Cancel order in transaction
    const cancelledOrder = await prisma.$transaction(async (tx) => {
      // Update order status to cancelled
      const order = await tx.order.update({
        where: { id: params.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          notes: existingOrder.status === 'PENDING' 
            ? 'Order cancelled by user' 
            : `Order cancelled from ${existingOrder.status} status`
        }
      });

      // Restore product stock
      for (const item of existingOrder.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            stock: {
              increment: item.quantity
            }
          }
        });
      }

      // Create transaction record
      await tx.transaction.create({
        data: {
          orderId: params.id,
          type: 'CANCELLATION',
          amount: 0,
          status: 'COMPLETED',
          description: `Order ${existingOrder.orderNumber} cancelled`,
          metadata: JSON.stringify({
            cancelledBy: session.user.id,
            cancelledAt: new Date().toISOString(),
            previousStatus: existingOrder.status
          })
        }
      });

      return order;
    });

    return NextResponse.json({ 
      message: 'Order cancelled successfully',
      order: {
        id: cancelledOrder.id,
        orderNumber: existingOrder.orderNumber,
        status: cancelledOrder.status,
        cancelledAt: cancelledOrder.cancelledAt
      }
    });

  } catch (error) {
    console.error('Error cancelling order:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}