import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const updateVariantSchema = z.object({
  name: z.string().min(1, 'Variant name is required').optional(),
  sku: z.string().min(1, 'SKU is required').optional(),
  price: z.number().positive('Price must be positive').optional(),
  comparePrice: z.number().positive().optional(),
  costPrice: z.number().positive().optional(),
  quantity: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  weight: z.number().positive().optional(),
  dimensions: z.object({
    length: z.number().positive().optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
  }).optional(),
  attributes: z.record(z.string()).optional(),
  images: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

// GET /api/products/[id]/variants/[variantId] - Get specific variant
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; variantId: string } }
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

    // Get variant
    const variant = await prisma.productVariant.findFirst({
      where: {
        id: params.variantId,
        productId: params.id,
      },
    });

    if (!variant) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }

    // Parse JSON fields for response
    const responseVariant = {
      ...variant,
      attributes: JSON.parse(variant.attributes as string),
      images: JSON.parse(variant.images as string),
      dimensions: variant.dimensions ? JSON.parse(variant.dimensions as string) : null,
    };

    return NextResponse.json(responseVariant);

  } catch (error) {
    console.error('Error fetching product variant:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/products/[id]/variants/[variantId] - Update variant
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string; variantId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists and user has access
    const product = await prisma.product.findUnique({
      where: { id: params.id },
      select: { id: true, vendorId: true }
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check if variant exists
    const existingVariant = await prisma.productVariant.findFirst({
      where: {
        id: params.variantId,
        productId: params.id,
      },
      select: { id: true, sku: true }
    });

    if (!existingVariant) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }

    const body = await request.json();
    const data = updateVariantSchema.parse(body);

    // Check SKU uniqueness if being updated
    if (data.sku && data.sku !== existingVariant.sku) {
      const skuExists = await prisma.productVariant.findUnique({
        where: { sku: data.sku }
      });
      
      if (skuExists) {
        return NextResponse.json({ error: 'SKU already exists' }, { status: 400 });
      }
    }

    // Prepare update data
    const updateData: any = { ...data };
    
    if (data.attributes) {
      updateData.attributes = JSON.stringify(data.attributes);
    }
    
    if (data.images) {
      updateData.images = JSON.stringify(data.images);
    }
    
    if (data.dimensions) {
      updateData.dimensions = JSON.stringify(data.dimensions);
    }

    // Update variant
    const updatedVariant = await prisma.productVariant.update({
      where: { id: params.variantId },
      data: updateData,
    });

    // Parse JSON fields for response
    const responseVariant = {
      ...updatedVariant,
      attributes: JSON.parse(updatedVariant.attributes as string),
      images: JSON.parse(updatedVariant.images as string),
      dimensions: updatedVariant.dimensions ? JSON.parse(updatedVariant.dimensions as string) : null,
    };

    return NextResponse.json(responseVariant);

  } catch (error) {
    console.error('Error updating product variant:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid variant data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/products/[id]/variants/[variantId] - Delete variant
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; variantId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists and user has access
    const product = await prisma.product.findUnique({
      where: { id: params.id },
      select: { id: true, vendorId: true }
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check if variant exists
    const existingVariant = await prisma.productVariant.findFirst({
      where: {
        id: params.variantId,
        productId: params.id,
      },
    });

    if (!existingVariant) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }

    // Check if variant is used in any pending orders
    const pendingOrders = await prisma.orderItem.findFirst({
      where: {
        productVariantId: params.variantId,
        order: {
          status: {
            in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'],
          },
        },
      },
    });

    if (pendingOrders) {
      return NextResponse.json({ 
        error: 'Cannot delete variant that is used in pending orders' 
      }, { status: 400 });
    }

    // Delete variant
    await prisma.productVariant.delete({
      where: { id: params.variantId },
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Variant deleted successfully' 
    });

  } catch (error) {
    console.error('Error deleting product variant:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}