import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const createVariantSchema = z.object({
  name: z.string().min(1, 'Variant name is required'),
  sku: z.string().min(1, 'SKU is required'),
  price: z.number().positive('Price must be positive').optional(),
  comparePrice: z.number().positive().optional(),
  costPrice: z.number().positive().optional(),
  quantity: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(10),
  weight: z.number().positive().optional(),
  dimensions: z.object({
    length: z.number().positive().optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
  }).optional(),
  attributes: z.record(z.string()).default({}), // e.g., { color: "red", size: "M" }
  images: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

const updateVariantSchema = createVariantSchema.partial();

const querySchema = z.object({
  page: z.string().transform(Number).pipe(z.number().int().positive()).default('1'),
  limit: z.string().transform(Number).pipe(z.number().int().positive().max(100)).default('10'),
  active: z.string().transform(val => val === 'true').optional(),
});

// GET /api/products/[id]/variants - List product variants
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists and user has access
    const product = await prisma.product.findUnique({
      where: { id: params.id },
      select: { id: true, vendorId: true, name: true }
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    const where: any = { productId: params.id };
    
    if (query.active !== undefined) {
      where.isActive = query.active;
    }

    // Calculate pagination
    const skip = (query.page - 1) * query.limit;

    // Get variants
    const [variants, total] = await Promise.all([
      prisma.productVariant.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.productVariant.count({ where }),
    ]);

    // Parse JSON fields for response
    const responseVariants = variants.map(variant => ({
      ...variant,
      attributes: JSON.parse(variant.attributes as string),
      images: JSON.parse(variant.images as string),
      dimensions: variant.dimensions ? JSON.parse(variant.dimensions as string) : null,
    }));

    return NextResponse.json({
      variants: responseVariants,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
      product: {
        id: product.id,
        name: product.name,
      }
    });

  } catch (error) {
    console.error('Error fetching product variants:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/products/[id]/variants - Create new variant
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists and user has access
    const product = await prisma.product.findUnique({
      where: { id: params.id },
      select: { id: true, vendorId: true, name: true, price: true }
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const data = createVariantSchema.parse(body);

    // Check if SKU already exists
    const existingSku = await prisma.productVariant.findUnique({
      where: { sku: data.sku }
    });
    
    if (existingSku) {
      return NextResponse.json({ error: 'SKU already exists' }, { status: 400 });
    }

    // Create variant
    const variant = await prisma.productVariant.create({
      data: {
        ...data,
        productId: params.id,
        price: data.price || product.price, // Use product price as default
        attributes: JSON.stringify(data.attributes),
        images: JSON.stringify(data.images),
        dimensions: data.dimensions ? JSON.stringify(data.dimensions) : null,
      },
    });

    // Parse JSON fields for response
    const responseVariant = {
      ...variant,
      attributes: JSON.parse(variant.attributes as string),
      images: JSON.parse(variant.images as string),
      dimensions: variant.dimensions ? JSON.parse(variant.dimensions as string) : null,
    };

    return NextResponse.json(responseVariant, { status: 201 });

  } catch (error) {
    console.error('Error creating product variant:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid variant data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}