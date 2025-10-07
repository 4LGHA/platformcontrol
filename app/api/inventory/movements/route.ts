import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const movementsQuerySchema = z.object({
  productId: z.string().optional(),
  vendorId: z.string().optional(),
  type: z.enum(['ADJUSTMENT', 'RESTOCK', 'SALE', 'RETURN', 'DAMAGE', 'TRANSFER']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.string().transform(val => parseInt(val) || 1),
  limit: z.string().transform(val => Math.min(parseInt(val) || 20, 100)),
  sortBy: z.enum(['createdAt', 'quantity', 'type']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
})

// GET /api/inventory/movements - Get stock movement history
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    const validatedQuery = movementsQuerySchema.parse(queryParams)

    const {
      page,
      limit,
      productId,
      vendorId,
      type,
      startDate,
      endDate,
      sortBy,
      sortOrder,
    } = validatedQuery

    const skip = (page - 1) * limit

    // Build where clause
    const where: any = {}

    // Role-based filtering
    if (session.user.role === 'VENDOR') {
      where.product = {
        vendorId: session.user.id,
      }
    } else if (vendorId && session.user.role === 'ADMIN') {
      where.product = {
        vendorId: vendorId,
      }
    }

    if (productId) {
      where.productId = productId
    }

    if (type) {
      where.type = type
    }

    // Date range filtering
    if (startDate || endDate) {
      where.createdAt = {}
      if (startDate) {
        where.createdAt.gte = new Date(startDate)
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate)
      }
    }

    // Get movements with related data
    const [movements, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              vendor: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          performedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
      prisma.stockMovement.count({ where }),
    ])

    // Get movement statistics
    const stats = await getMovementStats(session.user.id, session.user.role, {
      productId,
      vendorId,
      startDate,
      endDate,
    })

    return NextResponse.json({
      success: true,
      data: {
        movements: movements.map(movement => ({
          id: movement.id,
          type: movement.type,
          quantity: movement.quantity,
          previousStock: movement.previousStock,
          newStock: movement.newStock,
          reason: movement.reason,
          notes: movement.notes,
          cost: movement.cost,
          supplierId: movement.supplierId,
          referenceNumber: movement.referenceNumber,
          createdAt: movement.createdAt,
          product: movement.product,
          performedBy: movement.performedBy,
        })),
        stats,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    })
  } catch (error) {
    console.error('Error fetching stock movements:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to fetch stock movements' },
      { status: 500 }
    )
  }
}

// Helper function to get movement statistics
async function getMovementStats(
  userId: string,
  userRole: string,
  filters: {
    productId?: string
    vendorId?: string
    startDate?: string
    endDate?: string
  }
) {
  try {
    const where: any = {}

    // Role-based filtering
    if (userRole === 'VENDOR') {
      where.product = {
        vendorId: userId,
      }
    } else if (filters.vendorId && userRole === 'ADMIN') {
      where.product = {
        vendorId: filters.vendorId,
      }
    }

    if (filters.productId) {
      where.productId = filters.productId
    }

    // Date range filtering
    if (filters.startDate || filters.endDate) {
      where.createdAt = {}
      if (filters.startDate) {
        where.createdAt.gte = new Date(filters.startDate)
      }
      if (filters.endDate) {
        where.createdAt.lte = new Date(filters.endDate)
      }
    }

    // Get movement counts by type
    const movementsByType = await prisma.stockMovement.groupBy({
      by: ['type'],
      where,
      _count: {
        id: true,
      },
      _sum: {
        quantity: true,
      },
    })

    // Get total movements
    const totalMovements = await prisma.stockMovement.count({ where })

    // Get recent activity (last 7 days)
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    const recentActivity = await prisma.stockMovement.count({
      where: {
        ...where,
        createdAt: {
          gte: sevenDaysAgo,
        },
      },
    })

    // Calculate value of movements (for restocks with cost)
    const valueMovements = await prisma.stockMovement.aggregate({
      where: {
        ...where,
        cost: {
          not: null,
        },
      },
      _sum: {
        cost: true,
      },
    })

    // Format movement types data
    const movementTypes = movementsByType.reduce((acc, movement) => {
      acc[movement.type] = {
        count: movement._count.id,
        totalQuantity: movement._sum.quantity || 0,
      }
      return acc
    }, {} as Record<string, { count: number; totalQuantity: number }>)

    return {
      totalMovements,
      recentActivity,
      totalValue: valueMovements._sum.cost || 0,
      movementTypes,
    }
  } catch (error) {
    console.error('Error calculating movement stats:', error)
    return {
      totalMovements: 0,
      recentActivity: 0,
      totalValue: 0,
      movementTypes: {},
    }
  }
}

