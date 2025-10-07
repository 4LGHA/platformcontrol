import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schema for updating categories
const updateCategorySchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  image: z.string().optional(),
  parentId: z.string().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

// GET /api/categories/[id] - Get single category with children
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const category = await prisma.category.findUnique({
      where: { id: params.id },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          }
        },
        children: {
          orderBy: [
            { sortOrder: 'asc' },
            { name: 'asc' }
          ],
          include: {
            _count: {
              select: {
                products: true,
                children: true,
              }
            }
          }
        },
        products: {
          where: {
            status: 'ACTIVE'
          },
          select: {
            id: true,
            name: true,
            slug: true,
            price: true,
            thumbnail: true,
            isFeatured: true,
          },
          take: 10, // Limit to recent products
          orderBy: {
            createdAt: 'desc'
          }
        },
        _count: {
          select: {
            products: true,
            children: true,
          }
        }
      },
    });

    if (!category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    return NextResponse.json(category);

  } catch (error) {
    console.error('Error fetching category:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/categories/[id] - Update category
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admins can update categories
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    // Check if category exists
    const existingCategory = await prisma.category.findUnique({
      where: { id: params.id },
      select: { id: true, name: true, slug: true, parentId: true }
    });

    if (!existingCategory) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    const body = await request.json();
    const data = updateCategorySchema.parse(body);

    // Validate parent category changes
    if (data.parentId !== undefined) {
      if (data.parentId === params.id) {
        return NextResponse.json({ 
          error: 'Category cannot be its own parent' 
        }, { status: 400 });
      }

      if (data.parentId) {
        // Check if parent exists
        const parentCategory = await prisma.category.findUnique({
          where: { id: data.parentId },
          select: { id: true, parentId: true }
        });
        
        if (!parentCategory) {
          return NextResponse.json({ error: 'Parent category not found' }, { status: 400 });
        }

        // Check for circular reference
        let currentParent = parentCategory;
        let depth = 1;
        
        while (currentParent.parentId && depth < 10) { // Prevent infinite loop
          if (currentParent.parentId === params.id) {
            return NextResponse.json({ 
              error: 'Cannot create circular reference in category hierarchy' 
            }, { status: 400 });
          }
          
          currentParent = await prisma.category.findUnique({
            where: { id: currentParent.parentId },
            select: { id: true, parentId: true }
          }) as any;
          
          depth++;
        }

        // Check depth limit (max 3 levels)
        if (depth >= 3) {
          return NextResponse.json({ 
            error: 'Maximum category depth (3 levels) exceeded' 
          }, { status: 400 });
        }
      }
    }

    // Update slug if name is being changed
    let updateData: any = { ...data };
    
    if (data.name && data.name !== existingCategory.name) {
      const baseSlug = data.name.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      
      let slug = baseSlug;
      let counter = 1;
      
      while (true) {
        const existingSlug = await prisma.category.findUnique({ 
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

    // Update category
    const category = await prisma.category.update({
      where: { id: params.id },
      data: updateData,
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
          }
        },
        children: {
          orderBy: [
            { sortOrder: 'asc' },
            { name: 'asc' }
          ],
          include: {
            _count: {
              select: {
                products: true,
                children: true,
              }
            }
          }
        },
        _count: {
          select: {
            products: true,
            children: true,
          }
        }
      },
    });

    return NextResponse.json(category);

  } catch (error) {
    console.error('Error updating category:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid category data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/categories/[id] - Delete category
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admins can delete categories
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    // Check if category exists and get counts
    const existingCategory = await prisma.category.findUnique({
      where: { id: params.id },
      select: { 
        id: true, 
        name: true,
        _count: {
          select: {
            products: true,
            children: true,
          }
        }
      }
    });

    if (!existingCategory) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    // Check if category has products
    if (existingCategory._count.products > 0) {
      return NextResponse.json({ 
        error: `Cannot delete category with ${existingCategory._count.products} products. Move products to another category first.` 
      }, { status: 400 });
    }

    // Check if category has children
    if (existingCategory._count.children > 0) {
      return NextResponse.json({ 
        error: `Cannot delete category with ${existingCategory._count.children} subcategories. Delete or move subcategories first.` 
      }, { status: 400 });
    }

    // Delete category
    await prisma.category.delete({
      where: { id: params.id }
    });

    return NextResponse.json({ 
      message: 'Category deleted successfully',
      deletedCategory: {
        id: existingCategory.id,
        name: existingCategory.name
      }
    });

  } catch (error) {
    console.error('Error deleting category:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}