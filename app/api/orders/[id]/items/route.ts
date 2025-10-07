import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const addItemSchema = z.object({
  productId: z.string().min(1, 'Product ID is required'),
  productVariantId: z.string().optional(),
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
  price: z.number().positive('Price must be positive').optional(),
});

const updateItemSchema = z.object({
  quantity: z.number().int().min(1, 'Quantity must be at least 1').optional(),
  price: z.number().positive('Price must be positive').optional(),
});

// GET /api/orders/[id]/items - Get order items
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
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
        }
      }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Parse JSON fields for variants
    const itemsWithParsedVariants = order.items.map(item => ({
      ...item,
      productVariant: item.productVariant ? {
        ...item.productVariant,
        attributes: JSON.parse(item.productVariant.attributes as string),
        images: JSON.parse(item.productVariant.images as string),
      } : null
    }));

    return NextResponse.json({
      orderId: order.id,
      orderStatus: order.status,
      items: itemsWithParsedVariants
    });

  } catch (error) {
    console.error('Error fetching order items:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/orders/[id]/items - Add item to order
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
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
        userId: true,
        items: {
          select: {
            productId: true,
            productVariantId: true,
            quantity: true,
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

    const body = await request.json();
    const data = addItemSchema.parse(body);

    // Validate product exists and is active
    const product = await prisma.product.findFirst({
      where: {
        id: data.productId,
        status: 'ACTIVE'
      },
      select: {
        id: true,
        name: true,
        price: true,
        stock: true,
        vendorId: true,
      }
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found or inactive' }, { status: 404 });
    }

    // Validate variant if provided
    let variant = null;
    if (data.productVariantId) {
      variant = await prisma.productVariant.findFirst({
        where: {
          id: data.productVariantId,
          productId: data.productId,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          price: true,
          quantity: true,
        }
      });

      if (!variant) {
        return NextResponse.json({ error: 'Product variant not found or inactive' }, { status: 404 });
      }
    }

    // Check stock availability
    const availableStock = variant ? variant.quantity : product.stock;
    const currentQuantity = order.items.find(item => 
      item.productId === data.productId && 
      item.productVariantId === data.productVariantId
    )?.quantity || 0;

    if (availableStock < (currentQuantity + data.quantity)) {
      return NextResponse.json({ 
        error: 'Insufficient stock available',
        available: availableStock,
        requested: currentQuantity + data.quantity
      }, { status: 400 });
    }

    // Determine price
    const itemPrice = data.price || variant?.price || product.price;

    // Add item to order in transaction
    const result = await prisma.$transaction(async (tx) => {
      // Check if item already exists in order
      const existingItem = await tx.orderItem.findFirst({
        where: {
          orderId: params.id,
          productId: data.productId,
          productVariantId: data.productVariantId,
        }
      });

      let orderItem;
      if (existingItem) {
        // Update existing item quantity
        orderItem = await tx.orderItem.update({
          where: { id: existingItem.id },
          data: {
            quantity: existingItem.quantity + data.quantity,
            price: itemPrice,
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
      } else {
        // Create new item
        orderItem = await tx.orderItem.create({
          data: {
            orderId: params.id,
            productId: data.productId,
            productVariantId: data.productVariantId,
            quantity: data.quantity,
            price: itemPrice,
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
      }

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

      return orderItem;
    });

    // Parse JSON fields for response
    const responseItem = {
      ...result,
      productVariant: result.productVariant ? {
        ...result.productVariant,
        attributes: JSON.parse(result.productVariant.attributes as string),
      } : null
    };

    return NextResponse.json(responseItem, { status: 201 });

  } catch (error) {
    console.error('Error adding item to order:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid item data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}