import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const searchQuerySchema = z.object({
  q: z.string().optional(), // Search query
  category: z.string().optional(), // Category ID or slug
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  vendor: z.string().optional(), // Vendor ID
  inStock: z.coerce.boolean().optional(),
  featured: z.coerce.boolean().optional(),
  rating: z.coerce.number().min(1).max(5).optional(), // Minimum rating
  sortBy: z.enum(['name', 'price', 'rating', 'createdAt', 'popularity']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
})

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    const validatedQuery = searchQuerySchema.parse(queryParams)

    // Build where clause
    const where: any = {
      isActive: true,
    }

    // Text search
    if (validatedQuery.q) {
      where.OR = [
        {
          name: {
            contains: validatedQuery.q,
            mode: 'insensitive',
          },
        },
        {
          description: {
            contains: validatedQuery.q,
            mode: 'insensitive',
          },
        },
        {
          tags: {
            hasSome: [validatedQuery.q],
          },
        },
      ]
    }

    // Category filter
    if (validatedQuery.category) {
      where.OR = [
        ...(where.OR || []),
        {
          category: {
            OR: [
              { id: validatedQuery.category },
              { slug: validatedQuery.category },
            ],
          },
        },
      ]
    }

    // Price range filter
    if (validatedQuery.minPrice !== undefined || validatedQuery.maxPrice !== undefined) {
      where.price = {}
      if (validatedQuery.minPrice !== undefined) {
        where.price.gte = validatedQuery.minPrice
      }
      if (validatedQuery.maxPrice !== undefined) {
        where.price.lte = validatedQuery.maxPrice
      }
    }

    // Vendor filter
    if (validatedQuery.vendor) {
      where.vendorId = validatedQuery.vendor
    }

    // Stock filter
    if (validatedQuery.inStock) {
      where.stock = {
        gt: 0,
      }
    }

    // Featured filter
    if (validatedQuery.featured) {
      where.isFeatured = true
    }

    // Rating filter (products with average rating >= specified value)
    if (validatedQuery.rating) {
      where.reviews = {
        some: {},
      }
    }

    // Build orderBy clause
    let orderBy: any = {}
    switch (validatedQuery.sortBy) {
      case 'name':
        orderBy = { name: validatedQuery.sortOrder }
        break
      case 'price':
        orderBy = { price: validatedQuery.sortOrder }
        break
      case 'rating':
        orderBy = { averageRating: validatedQuery.sortOrder }
        break
      case 'popularity':
        orderBy = { totalSales: validatedQuery.sortOrder }
        break
      case 'createdAt':
      default:
        orderBy = { createdAt: validatedQuery.sortOrder }
        break
    }

    // Calculate pagination
    const skip = (validatedQuery.page - 1) * validatedQuery.limit

    // Execute search query
    const [products, totalCount] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          reviews: {
            select: {
              rating: true,
            },
          },
          _count: {
            select: {
              reviews: true,
              orderItems: true,
            },
          },
        },
        orderBy,
        skip,
        take: validatedQuery.limit,
      }),
      prisma.product.count({ where }),
    ])

    // Filter by rating if specified (post-query filtering for complex aggregation)
    let filteredProducts = products
    if (validatedQuery.rating) {
      filteredProducts = products.filter(product => {
        if (product.reviews.length === 0) return false
        const avgRating = product.reviews.reduce((sum, review) => sum + review.rating, 0) / product.reviews.length
        return avgRating >= validatedQuery.rating!
      })
    }

    // Calculate facets for filtering UI
    const facets = await calculateFacets(where, validatedQuery.q)

    // Format response
    const formattedProducts = filteredProducts.map(product => ({
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      images: product.images,
      stock: product.stock,
      isActive: product.isActive,
      isFeatured: product.isFeatured,
      tags: product.tags,
      averageRating: product.averageRating,
      totalReviews: product._count.reviews,
      totalSales: product._count.orderItems,
      category: product.category,
      vendor: product.vendor,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    }))

    const totalPages = Math.ceil(totalCount / validatedQuery.limit)

    return NextResponse.json({
      success: true,
      data: {
        products: formattedProducts,
        pagination: {
          page: validatedQuery.page,
          limit: validatedQuery.limit,
          totalCount,
          totalPages,
          hasNextPage: validatedQuery.page < totalPages,
          hasPreviousPage: validatedQuery.page > 1,
        },
        facets,
        query: validatedQuery,
      },
    })
  } catch (error) {
    console.error('Error searching products:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid search parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to search products' },
      { status: 500 }
    )
  }
}

async function calculateFacets(baseWhere: any, searchQuery?: string) {
  try {
    // Get categories with product counts
    const categories = await prisma.category.findMany({
      where: {
        products: {
          some: baseWhere,
        },
      },
      include: {
        _count: {
          select: {
            products: {
              where: baseWhere,
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    })

    // Get vendors with product counts
    const vendors = await prisma.user.findMany({
      where: {
        role: 'VENDOR',
        products: {
          some: baseWhere,
        },
      },
      include: {
        _count: {
          select: {
            products: {
              where: baseWhere,
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    })

    // Get price ranges
    const priceStats = await prisma.product.aggregate({
      where: baseWhere,
      _min: {
        price: true,
      },
      _max: {
        price: true,
      },
    })

    // Get rating distribution
    const ratingDistribution = await prisma.productReview.groupBy({
      by: ['rating'],
      where: {
        product: baseWhere,
      },
      _count: {
        rating: true,
      },
      orderBy: {
        rating: 'desc',
      },
    })

    return {
      categories: categories.map(cat => ({
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        count: cat._count.products,
      })),
      vendors: vendors.map(vendor => ({
        id: vendor.id,
        name: vendor.name,
        count: vendor._count.products,
      })),
      priceRange: {
        min: priceStats._min.price || 0,
        max: priceStats._max.price || 0,
      },
      ratings: ratingDistribution.map(rating => ({
        rating: rating.rating,
        count: rating._count.rating,
      })),
    }
  } catch (error) {
    console.error('Error calculating facets:', error)
    return {
      categories: [],
      vendors: [],
      priceRange: { min: 0, max: 0 },
      ratings: [],
    }
  }
}
