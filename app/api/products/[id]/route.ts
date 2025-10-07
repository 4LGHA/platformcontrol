import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schema for updating products
const updateProductSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  shortDescription: z.string().optional(),
  sku: z.string().min(1).optional(),
  price: z.number().positive().optional(),
  comparePrice: z.number().positive().optional(),
  costPrice: z.number().positive().optional(),
  categoryId: z.string().optional(),
  trackQuantity: z.boolean().optional(),
  quantity: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  weight: z.number().positive().optional(),
  dimensions: z.string().optional(),
  metaTitle: z.string().optional(),
  metaDescription: z.string().optional(),
  tags: z.array(z.string()).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  isDigital: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  images: z.array(z.string()).optional(),
  thumbnail: z.string().optional(),
});

// GET /api/products/[id] - Get single product
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const product = await prisma.product.findUnique({
      where: { id: params.id },
      include: {
        vendor: {
          select: {
            id: true,
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                businessName: true,
                businessPhone: true,
                website: true,
              }
            }
          }
        },
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
          }
        },
        reviews: {
          include: {
            user: {
              select: {
                id: true,
                profile: {
                  select: {
                    firstName: true,
                    lastName: true,
                    avatar: true,
                  }
                }
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 10, // Limit recent reviews
        },
        _count: {
          select: {
            reviews: true,
            orderItems: true,
          }
        }
      },
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Calculate average rating
    const avgRating = product.reviews.length > 0
      ? product.reviews.reduce((sum, review) => sum + review.rating, 0) / product.reviews.length
      : 0;

    // Parse JSON fields and format response
    const responseProduct = {
      ...product,
      images: JSON.parse(product.images),
      tags: JSON.parse(product.tags),
      dimensions: product.dimensions ? JSON.parse(product.dimensions) : null,
      avgRating: Math.round(avgRating * 10) / 10,
      reviewCount: product._count.reviews,
      salesCount: product._count.orderItems,
      _count: undefined,
    };

    return NextResponse.json(responseProduct);

  } catch (error) {
    console.error('Error fetching product:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/products/[id] - Update product
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists
    const existingProduct = await prisma.product.findUnique({
      where: { id: params.id },
      select: { id: true, vendorId: true, sku: true }
    });

    if (!existingProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && existingProduct.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const data = updateProductSchema.parse(body);

    // Check SKU uniqueness if being updated
    if (data.sku && data.sku !== existingProduct.sku) {
      const skuExists = await prisma.product.findUnique({
        where: { sku: data.sku }
      });
      
      if (skuExists) {
        return NextResponse.json({ error: 'SKU already exists' }, { status: 400 });
      }
    }

    // Verify category exists if being updated
    if (data.categoryId) {
      const category = await prisma.category.findUnique({
        where: { id: data.categoryId }
      });
      
      if (!category) {
        return NextResponse.json({ error: 'Category not found' }, { status: 400 });
      }
    }

    // Update slug if name is being changed
    let updateData: any = { ...data };
    
    if (data.name) {
      const baseSlug = data.name.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      
      let slug = baseSlug;
      let counter = 1;
      
      while (true) {
        const existingSlug = await prisma.product.findUnique({ 
          where: { slug },
          select: { id: true }
        });
        
        if (!existingSlug || existingSlug.id === params.id) {
          break;
        }
        
        slug = `${baseSlug}-${counter}`;
        counter++;
      }
      
      updateData.slug = slug;
    }

    // Convert arrays to JSON strings for storage
    if (data.tags) {
      updateData.tags = JSON.stringify(data.tags);
    }
    
    if (data.images) {
      updateData.images = JSON.stringify(data.images);
    }
    
    if (data.dimensions) {
      updateData.dimensions = JSON.stringify(data.dimensions);
    }

    // Update product
    const product = await prisma.product.update({
      where: { id: params.id },
      data: updateData,
      include: {
        vendor: {
          select: {
            id: true,
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                businessName: true,
              }
            }
          }
        },
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
          }
        },
      },
    });

    // Parse JSON fields for response
    const responseProduct = {
      ...product,
      images: JSON.parse(product.images),
      tags: JSON.parse(product.tags),
      dimensions: product.dimensions ? JSON.parse(product.dimensions) : null,
    };

    return NextResponse.json(responseProduct);

  } catch (error) {
    console.error('Error updating product:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid product data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/products/[id] - Delete product
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if product exists
    const existingProduct = await prisma.product.findUnique({
      where: { id: params.id },
      select: { 
        id: true, 
        vendorId: true, 
        name: true,
        _count: {
          select: {
            orderItems: true
          }
        }
      }
    });

    if (!existingProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Role-based access control
    if (session.user.role === 'VENDOR' && existingProduct.vendorId !== session.user.id) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check if product has orders (prevent deletion if it has sales history)
    if (existingProduct._count.orderItems > 0) {
      return NextResponse.json({ 
        error: 'Cannot delete product with existing orders. Consider archiving instead.' 
      }, { status: 400 });
    }

    // Delete product (this will cascade delete reviews due to schema)
    await prisma.product.delete({
      where: { id: params.id }
    });

    return NextResponse.json({ 
      message: 'Product deleted successfully',
      deletedProduct: {
        id: existingProduct.id,
        name: existingProduct.name
      }
    });

  } catch (error) {
    console.error('Error deleting product:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}