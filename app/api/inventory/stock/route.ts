import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const stockUpdateSchema = z.object({
  productId: z.string(),
  quantity: z.number().int(),
  type: z.enum(['ADJUSTMENT', 'RESTOCK', 'SALE', 'RETURN', 'DAMAGE', 'TRANSFER']),
  reason: z.string().optional(),
  notes: z.string().optional(),
  cost: z.number().optional(), // Cost per unit for restocking
  supplierId: z.string().optional(),
  referenceNumber: z.string().optional(), // PO number, invoice number, etc.
})

const stockQuerySchema = z.object({
  productId: z.string().optional(),
  vendorId: z.string().optional(),
  lowStock: z.boolean().optional(),
  outOfStock: z.boolean().optional(),
  page: z.string().transform(val => parseInt(val) || 1),
  limit: z.string().transform(val => Math.min(parseInt(val) || 20, 100)),
})

// GET /api/inventory/stock - Get stock information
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
    const validatedQuery = stockQuerySchema.parse(queryParams)

    const { page, limit, productId, vendorId, lowStock, outOfStock } = validatedQuery
    const skip = (page - 1) * limit

    // Build where clause
    const where: any = {}

    // Role-based filtering
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    } else if (vendorId && session.user.role === 'ADMIN') {
      where.vendorId = vendorId
    }

    if (productId) {
      where.id = productId
    }

    if (lowStock) {
      where.stock = {
        lte: prisma.$queryRaw`COALESCE("lowStockThreshold", 10)`,
      }
    }

    if (outOfStock) {
      where.stock = { lte: 0 }
    }

    // Get products with stock information
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          category: {
            select: {
              id: true,
              name: true,
            },
          },
          _count: {
            select: {
              stockMovements: true,
            },
          },
        },
        orderBy: [
          { stock: 'asc' }, // Show low stock items first
          { updatedAt: 'desc' },
        ],
        skip,
        take: limit,
      }),
      prisma.product.count({ where }),
    ])

    // Calculate stock status for each product
    const stockData = products.map(product => {
      const lowStockThreshold = product.lowStockThreshold || 10
      let stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' = 'IN_STOCK'

      if (product.stock <= 0) {
        stockStatus = 'OUT_OF_STOCK'
      } else if (product.stock <= lowStockThreshold) {
        stockStatus = 'LOW_STOCK'
      }

      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold,
        stockStatus,
        price: product.price,
        vendor: product.vendor,
        category: product.category,
        isActive: product.isActive,
        totalMovements: product._count.stockMovements,
        lastUpdated: product.updatedAt,
      }
    })

    // Get summary statistics
    const summary = await getStockSummary(session.user.id, session.user.role)

    return NextResponse.json({
      success: true,
      data: {
        products: stockData,
        summary,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    })
  } catch (error) {
    console.error('Error fetching stock information:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to fetch stock information' },
      { status: 500 }
    )
  }
}

// POST /api/inventory/stock - Update stock levels
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = stockUpdateSchema.parse(body)

    // Check if product exists and user has permission
    const product = await prisma.product.findUnique({
      where: { id: validatedData.productId },
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    })

    if (!product) {
      return NextResponse.json(
        { error: 'Product not found' },
        { status: 404 }
      )
    }

    // Check permissions
    if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
      return NextResponse.json(
        { error: 'You can only update stock for your own products' },
        { status: 403 }
      )
    }

    // Calculate new stock level
    let newStock = product.stock
    let movementQuantity = validatedData.quantity

    switch (validatedData.type) {
      case 'ADJUSTMENT':
        newStock = validatedData.quantity // Direct adjustment to specific amount
        movementQuantity = validatedData.quantity - product.stock
        break
      case 'RESTOCK':
        newStock = product.stock + validatedData.quantity
        break
      case 'SALE':
        newStock = product.stock - validatedData.quantity
        movementQuantity = -validatedData.quantity
        break
      case 'RETURN':
        newStock = product.stock + validatedData.quantity
        break
      case 'DAMAGE':
        newStock = product.stock - validatedData.quantity
        movementQuantity = -validatedData.quantity
        break
      case 'TRANSFER':
        newStock = product.stock - validatedData.quantity
        movementQuantity = -validatedData.quantity
        break
    }

    // Ensure stock doesn't go negative
    if (newStock < 0) {
      return NextResponse.json(
        { error: 'Insufficient stock for this operation' },
        { status: 400 }
      )
    }

    // Update stock in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Update product stock
      const updatedProduct = await tx.product.update({
        where: { id: validatedData.productId },
        data: {
          stock: newStock,
          updatedAt: new Date(),
        },
      })

      // Create stock movement record
      const stockMovement = await tx.stockMovement.create({
        data: {
          productId: validatedData.productId,
          type: validatedData.type,
          quantity: movementQuantity,
          previousStock: product.stock,
          newStock: newStock,
          reason: validatedData.reason,
          notes: validatedData.notes,
          cost: validatedData.cost,
          supplierId: validatedData.supplierId,
          referenceNumber: validatedData.referenceNumber,
          performedById: session.user.id,
        },
      })

      // Check if stock is now low and create alert if needed
      const lowStockThreshold = product.lowStockThreshold || 10
      if (newStock <= lowStockThreshold && product.stock > lowStockThreshold) {
        await tx.notification.create({
          data: {
            userId: product.vendorId,
            type: 'LOW_STOCK_ALERT',
            title: 'Low Stock Alert',
            message: `Product "${product.name}" is running low on stock (${newStock} remaining)`,
            data: {
              productId: product.id,
              currentStock: newStock,
              threshold: lowStockThreshold,
            },
          },
        })
      }

      return { updatedProduct, stockMovement }
    })

    return NextResponse.json({
      success: true,
      message: 'Stock updated successfully',
      data: {
        productId: result.updatedProduct.id,
        previousStock: product.stock,
        newStock: result.updatedProduct.stock,
        movement: {
          id: result.stockMovement.id,
          type: result.stockMovement.type,
          quantity: result.stockMovement.quantity,
          createdAt: result.stockMovement.createdAt,
        },
      },
    })
  } catch (error) {
    console.error('Error updating stock:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid stock update data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update stock' },
      { status: 500 }
    )
  }
}

// Helper function to get stock summary
async function getStockSummary(userId: string, userRole: string) {
  try {
    const where: any = {}
    
    if (userRole === 'VENDOR') {
      where.vendorId = userId
    }

    const [totalProducts, lowStockProducts, outOfStockProducts, totalValue] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.count({
        where: {
          ...where,
          stock: {
            lte: prisma.$queryRaw`COALESCE("lowStockThreshold", 10)`,
          },
        },
      }),
      prisma.product.count({
        where: {
          ...where,
          stock: { lte: 0 },
        },
      }),
      prisma.product.aggregate({
        where,
        _sum: {
          stock: true,
        },
      }),
    ])

    return {
      totalProducts,
      lowStockProducts,
      outOfStockProducts,
      inStockProducts: totalProducts - outOfStockProducts,
      totalStockUnits: totalValue._sum.stock || 0,
    }
  } catch (error) {
    console.error('Error calculating stock summary:', error)
    return {
      totalProducts: 0,
      lowStockProducts: 0,
      outOfStockProducts: 0,
      inStockProducts: 0,
      totalStockUnits: 0,
    }
  }
}

