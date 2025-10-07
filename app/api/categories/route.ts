import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const createCategorySchema = z.object({
  name: z.string().min(1, 'Category name is required'),
  description: z.string().optional(),
  image: z.string().optional(),
  parentId: z.string().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

const querySchema = z.object({
  includeInactive: z.string().transform(val => val === 'true').default('false'),
  parentId: z.string().optional(),
  flat: z.string().transform(val => val === 'true').default('false'),
});

// GET /api/categories - List categories with hierarchical structure
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    const where: any = {};
    
    if (!query.includeInactive) {
      where.isActive = true;
    }

    if (query.parentId !== undefined) {
      where.parentId = query.parentId || null;
    }

    if (query.flat) {
      // Return flat list of categories
      const categories = await prisma.category.findMany({
        where,
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' }
        ],
        include: {
          parent: {
            select: {
              id: true,
              name: true,
              slug: true,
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

      return NextResponse.json({ categories });
    }

    // Return hierarchical structure (root categories with children)
    const rootCategories = await prisma.category.findMany({
      where: {
        ...where,
        parentId: null,
      },
      orderBy: [
        { sortOrder: 'asc' },
        { name: 'asc' }
      ],
      include: {
        children: {
          where: query.includeInactive ? {} : { isActive: true },
          orderBy: [
            { sortOrder: 'asc' },
            { name: 'asc' }
          ],
          include: {
            children: {
              where: query.includeInactive ? {} : { isActive: true },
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

    return NextResponse.json({ categories: rootCategories });

  } catch (error) {
    console.error('Error fetching categories:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/categories - Create new category
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admins can create categories
    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const body = await request.json();
    const data = createCategorySchema.parse(body);

    // Generate unique slug from name
    const baseSlug = data.name.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    
    let slug = baseSlug;
    let counter = 1;
    
    while (await prisma.category.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    // Verify parent category exists if provided
    if (data.parentId) {
      const parentCategory = await prisma.category.findUnique({
        where: { id: data.parentId },
        select: { id: true, parentId: true }
      });
      
      if (!parentCategory) {
        return NextResponse.json({ error: 'Parent category not found' }, { status: 400 });
      }

      // Prevent creating categories more than 3 levels deep
      let depth = 1;
      let currentParent = parentCategory;
      
      while (currentParent.parentId && depth < 3) {
        currentParent = await prisma.category.findUnique({
          where: { id: currentParent.parentId },
          select: { id: true, parentId: true }
        }) as any;
        depth++;
      }
      
      if (depth >= 3) {
        return NextResponse.json({ 
          error: 'Maximum category depth (3 levels) exceeded' 
        }, { status: 400 });
      }
    }

    // Create category
    const category = await prisma.category.create({
      data: {
        ...data,
        slug,
      },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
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

    return NextResponse.json(category, { status: 201 });

  } catch (error) {
    console.error('Error creating category:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid category data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
