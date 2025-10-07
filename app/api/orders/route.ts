import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1),
  price: z.number().positive().optional(), // Optional, will be fetched from product
});

const createOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1),
  shippingAddress: z.object({
    street: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    zipCode: z.string().min(1),
    country: z.string().min(1),
  }),
  billingAddress: z.object({
    street: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    zipCode: z.string().min(1),
    country: z.string().min(1),
  }).optional(),
  shippingMethodId: z.string().optional(),
  notes: z.string().optional(),
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)),
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED']).optional(),
  userId: z.string().optional(),
  vendorId: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.enum(['createdAt', 'updatedAt', 'total', 'status']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// GET /api/orders - Get orders with filtering and pagination
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause based on user role and filters
    let whereClause: any = {};

    // Role-based filtering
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
    // ADMIN, LOGISTICS, FINANCE can see all orders

    // Apply additional filters
    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.userId && (session.user.role === 'ADMIN' || session.user.role === 'FINANCE')) {
      whereClause.userId = query.userId;
    }

    if (query.vendorId && (session.user.role === 'ADMIN' || session.user.role === 'LOGISTICS')) {
      whereClause.items = {
        some: {
          product: {
            vendorId: query.vendorId
          }
        }
      };
    }

    if (query.search) {
      whereClause.OR = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { user: { name: { contains: query.search, mode: 'insensitive' } } },
        { user: { email: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    // Get total count
    const totalCount = await prisma.order.count({ where: whereClause });

    // Get orders
    const orders = await prisma.order.findMany({
      where: whereClause,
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
        },
        _count: {
          select: {
            items: true,
            payments: true,
          }
        }
      },
      orderBy: {
        [query.sortBy]: query.sortOrder,
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    const totalPages = Math.ceil(totalCount / query.limit);

    return NextResponse.json({
      orders,
      pagination: {
        page: query.page,
        limit: query.limit,
        totalCount,
        totalPages,
        hasNext: query.page < totalPages,
        hasPrev: query.page > 1,
      }
    });

  } catch (error) {
    console.error('Error fetching orders:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/orders - Create new order
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const data = createOrderSchema.parse(body);

    // Validate products and calculate totals
    const productIds = data.items.map(item => item.productId);
    const products = await prisma.product.findMany({
      where: {
        id: { in: productIds },
        status: 'ACTIVE'
      },
      select: {
        id: true,
        name: true,
        price: true,
        stock: true,
        vendorId: true,
        vendor: {
          select: {
            id: true,
            name: true,
          }
        }
      }
    });

    if (products.length !== productIds.length) {
      const foundIds = products.map(p => p.id);
      const missingIds = productIds.filter(id => !foundIds.includes(id));
      return NextResponse.json({ 
        error: 'Some products not found or inactive',
        missingProducts: missingIds
      }, { status: 400 });
    }

    // Check stock availability
    const stockErrors = [];
    for (const item of data.items) {
      const product = products.find(p => p.id === item.productId);
      if (product && product.stock < item.quantity) {
        stockErrors.push({
          productId: item.productId,
          productName: product.name,
          requested: item.quantity,
          available: product.stock
        });
      }
    }

    if (stockErrors.length > 0) {
      return NextResponse.json({ 
        error: 'Insufficient stock for some products',
        stockErrors
      }, { status: 400 });
    }

    // Calculate totals
    let subtotal = 0;
    const orderItems = data.items.map(item => {
      const product = products.find(p => p.id === item.productId)!;
      const price = item.price || product.price;
      const total = price * item.quantity;
      subtotal += total;

      return {
        productId: item.productId,
        quantity: item.quantity,
        price: price,
        total: total,
      };
    });

    // Get shipping cost
    let shippingCost = 0;
    if (data.shippingMethodId) {
      const shippingMethod = await prisma.shippingMethod.findUnique({
        where: { id: data.shippingMethodId },
        select: { price: true }
      });
      shippingCost = shippingMethod?.price || 0;
    }

    // Calculate tax (simplified - 10% for now)
    const taxRate = 0.10;
    const tax = subtotal * taxRate;
    const total = subtotal + shippingCost + tax;

    // Generate order number
    const orderCount = await prisma.order.count();
    const orderNumber = `ORD-${Date.now()}-${(orderCount + 1).toString().padStart(4, '0')}`;

    // Create order in transaction
    const order = await prisma.$transaction(async (tx) => {
      // Create the order
      const newOrder = await tx.order.create({
        data: {
          orderNumber,
          userId: session.user.id,
          status: 'PENDING',
          subtotal,
          tax,
          shippingCost,
          total,
          shippingAddress: JSON.stringify(data.shippingAddress),
          billingAddress: JSON.stringify(data.billingAddress || data.shippingAddress),
          shippingMethodId: data.shippingMethodId,
          notes: data.notes,
          items: {
            create: orderItems
          }
        },
        include: {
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
          }
        }
      });

      // Update product stock
      for (const item of data.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            stock: {
              decrement: item.quantity
            }
          }
        });
      }

      return newOrder;
    });

    return NextResponse.json(order, { status: 201 });

  } catch (error) {
    console.error('Error creating order:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid order data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
