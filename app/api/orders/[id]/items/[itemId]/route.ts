import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schema
const updateItemSchema = z.object({
  quantity: z.number().int().min(1, 'Quantity must be at least 1').optional(),
  price: z.number().positive('Price must be positive').optional(),
});

// GET /api/orders/[id]/items/[itemId] - Get specific order item
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; itemId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if order exists and user has access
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

    const order = await prisma.order.findFirst({
      where: whereClause,
      select: { id: true, status: true }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Get the specific item
    const item = await prisma.orderItem.findFirst({
      where: {
        id: params.itemId,
        orderId: params.id,
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            thumbnail: true,
            images: true,
            sku: true,
            stock: true,
            vendor: {
              select: {
                id: true,
                name: true,
              }
            }
          }
        },
        productVariant: {
          select: {
            id: true,
            name: true,
            sku: true,
            attributes: true,
            images: true,
          }
        }
      }
    });

    if (!item) {
      return NextResponse.json({ error: 'Order item not found' }, { status: 404 });
    }

    // Parse JSON fields for variant
    const responseItem = {
      ...item,
      productVariant: item.productVariant ? {
        ...item.productVariant,
        attributes: JSON.parse(item.productVariant.attributes as string),
        images: JSON.parse(item.productVariant.images as string),
      } : null
    };

    return NextResponse.json(responseItem);

  } catch (error) {
    console.error('Error fetching order item:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/orders/[id]/items/[itemId] - Update order item
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string; itemId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if order exists and user has access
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

    const order = await prisma.order.findFirst({
      where: whereClause,
      select: { id: true, status: true }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Check if order can be modified
    const modifiableStatuses = ['PENDING', 'CONFIRMED'];
    if (!modifiableStatuses.includes(order.status)) {
      return NextResponse.json({ 
        error: `Cannot modify order with status ${order.status}` 
      }, { status: 400 });
    }

    // Check if item exists
    const existingItem = await prisma.orderItem.findFirst({
      where: {
        id: params.itemId,
        orderId: params.id,
      },
      include: {
        product: {
          select: {
            id: true,
            stock: true,
          }
        },
        productVariant: {
          select: {
            id: true,
            quantity: true,
          }
        }
      }
    });

    if (!existingItem) {
      return NextResponse.json({ error: 'Order item not found' }, { status: 404 });
    }

    const body = await request.json();
    const data = updateItemSchema.parse(body);

    // Check stock availability if quantity is being updated
    if (data.quantity) {
      const availableStock = existingItem.productVariant 
        ? existingItem.productVariant.quantity 
        : existingItem.product.stock;

      if (availableStock < data.quantity) {
        return NextResponse.json({ 
          error: 'Insufficient stock available',
          available: availableStock,
          requested: data.quantity
        }, { status: 400 });
      }
    }

    // Update item in transaction
    const result = await prisma.$transaction(async (tx) => {
      // Update the item
      const updatedItem = await tx.orderItem.update({
        where: { id: params.itemId },
        data: {
          ...(data.quantity && { quantity: data.quantity }),
          ...(data.price && { price: data.price }),
        },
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
          },
          productVariant: {
            select: {
              id: true,
              name: true,
              attributes: true,
            }
          }
        }
      });

      // Recalculate order totals
      const allItems = await tx.orderItem.findMany({
        where: { orderId: params.id },
        select: {
          quantity: true,
          price: true,
        }
      });

      const subtotal = allItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
      const tax = Math.round(subtotal * 0.1); // 10% tax
      const total = subtotal + tax;

      // Update order totals
      await tx.order.update({
        where: { id: params.id },
        data: {
          subtotal,
          tax,
          total,
        }
      });

      return updatedItem;
    });

    // Parse JSON fields for response
    const responseItem = {
      ...result,
      productVariant: result.productVariant ? {
        ...result.productVariant,
        attributes: JSON.parse(result.productVariant.attributes as string),
      } : null
    };

    return NextResponse.json(responseItem);

  } catch (error) {
    console.error('Error updating order item:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid item data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/orders/[id]/items/[itemId] - Remove item from order
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; itemId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if order exists and user has access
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

    const order = await prisma.order.findFirst({
      where: whereClause,
      select: { 
        id: true, 
        status: true,
        _count: {
          select: {
            items: true
          }
        }
      }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Check if order can be modified
    const modifiableStatuses = ['PENDING', 'CONFIRMED'];
    if (!modifiableStatuses.includes(order.status)) {
      return NextResponse.json({ 
        error: `Cannot modify order with status ${order.status}` 
      }, { status: 400 });
    }

    // Check if this is the last item in the order
    if (order._count.items <= 1) {
      return NextResponse.json({ 
        error: 'Cannot remove the last item from an order. Cancel the order instead.' 
      }, { status: 400 });
    }

    // Check if item exists
    const existingItem = await prisma.orderItem.findFirst({
      where: {
        id: params.itemId,
        orderId: params.id,
      },
    });

    if (!existingItem) {
      return NextResponse.json({ error: 'Order item not found' }, { status: 404 });
    }

    // Remove item in transaction
    await prisma.$transaction(async (tx) => {
      // Delete the item
      await tx.orderItem.delete({
        where: { id: params.itemId },
      });

      // Recalculate order totals
      const remainingItems = await tx.orderItem.findMany({
        where: { orderId: params.id },
        select: {
          quantity: true,
          price: true,
        }
      });

      const subtotal = remainingItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
      const tax = Math.round(subtotal * 0.1); // 10% tax
      const total = subtotal + tax;

      // Update order totals
      await tx.order.update({
        where: { id: params.id },
        data: {
          subtotal,
          tax,
          total,
        }
      });
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Item removed from order successfully' 
    });

  } catch (error) {
    console.error('Error removing order item:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}