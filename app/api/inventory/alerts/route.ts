import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const alertsQuerySchema = z.object({
  type: z.enum(['LOW_STOCK', 'OUT_OF_STOCK', 'OVERSTOCK']).optional(),
  vendorId: z.string().optional(),
  resolved: z.boolean().optional(),
  page: z.string().transform(val => parseInt(val) || 1),
  limit: z.string().transform(val => Math.min(parseInt(val) || 20, 100)),
})

const alertUpdateSchema = z.object({
  productId: z.string(),
  lowStockThreshold: z.number().int().min(0).optional(),
  overstockThreshold: z.number().int().min(0).optional(),
  enableAlerts: z.boolean().optional(),
})

const bulkAlertSchema = z.object({
  vendorId: z.string().optional(),
  lowStockThreshold: z.number().int().min(0),
  overstockThreshold: z.number().int().min(0).optional(),
})

// GET /api/inventory/alerts - Get inventory alerts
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
    const validatedQuery = alertsQuerySchema.parse(queryParams)

    const { page, limit, type, vendorId, resolved } = validatedQuery
    const skip = (page - 1) * limit

    // Build where clause for products
    const productWhere: any = {}

    // Role-based filtering
    if (session.user.role === 'VENDOR') {
      productWhere.vendorId = session.user.id
    } else if (vendorId && session.user.role === 'ADMIN') {
      productWhere.vendorId = vendorId
    }

    // Get products with stock issues
    const products = await prisma.product.findMany({
      where: productWhere,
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
      },
    })

    // Generate alerts based on current stock levels
    const alerts = []
    
    for (const product of products) {
      const lowStockThreshold = product.lowStockThreshold || 10
      const overstockThreshold = product.overstockThreshold || 1000

      // Check for low stock
      if (product.stock <= 0) {
        if (!type || type === 'OUT_OF_STOCK') {
          alerts.push({
            id: `${product.id}-out-of-stock`,
            type: 'OUT_OF_STOCK',
            severity: 'HIGH',
            product: {
              id: product.id,
              name: product.name,
              sku: product.sku,
              stock: product.stock,
              lowStockThreshold,
            },
            vendor: product.vendor,
            category: product.category,
            message: `Product "${product.name}" is out of stock`,
            createdAt: product.updatedAt,
            resolved: false,
          })
        }
      } else if (product.stock <= lowStockThreshold) {
        if (!type || type === 'LOW_STOCK') {
          alerts.push({
            id: `${product.id}-low-stock`,
            type: 'LOW_STOCK',
            severity: 'MEDIUM',
            product: {
              id: product.id,
              name: product.name,
              sku: product.sku,
              stock: product.stock,
              lowStockThreshold,
            },
            vendor: product.vendor,
            category: product.category,
            message: `Product "${product.name}" is running low on stock (${product.stock} remaining)`,
            createdAt: product.updatedAt,
            resolved: false,
          })
        }
      }

      // Check for overstock
      if (product.stock >= overstockThreshold) {
        if (!type || type === 'OVERSTOCK') {
          alerts.push({
            id: `${product.id}-overstock`,
            type: 'OVERSTOCK',
            severity: 'LOW',
            product: {
              id: product.id,
              name: product.name,
              sku: product.sku,
              stock: product.stock,
              overstockThreshold,
            },
            vendor: product.vendor,
            category: product.category,
            message: `Product "${product.name}" may be overstocked (${product.stock} units)`,
            createdAt: product.updatedAt,
            resolved: false,
          })
        }
      }
    }

    // Sort alerts by severity and date
    const severityOrder = { HIGH: 3, MEDIUM: 2, LOW: 1 }
    alerts.sort((a, b) => {
      const severityDiff = severityOrder[b.severity] - severityOrder[a.severity]
      if (severityDiff !== 0) return severityDiff
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })

    // Apply pagination
    const paginatedAlerts = alerts.slice(skip, skip + limit)
    const total = alerts.length

    // Get alert summary
    const summary = {
      total: alerts.length,
      outOfStock: alerts.filter(a => a.type === 'OUT_OF_STOCK').length,
      lowStock: alerts.filter(a => a.type === 'LOW_STOCK').length,
      overstock: alerts.filter(a => a.type === 'OVERSTOCK').length,
      high: alerts.filter(a => a.severity === 'HIGH').length,
      medium: alerts.filter(a => a.severity === 'MEDIUM').length,
      low: alerts.filter(a => a.severity === 'LOW').length,
    }

    return NextResponse.json({
      success: true,
      data: {
        alerts: paginatedAlerts,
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
    console.error('Error fetching inventory alerts:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to fetch inventory alerts' },
      { status: 500 }
    )
  }
}

// PUT /api/inventory/alerts - Update alert thresholds for a product
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = alertUpdateSchema.parse(body)

    // Check if product exists and user has permission
    const product = await prisma.product.findUnique({
      where: { id: validatedData.productId },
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
        { error: 'You can only update alert settings for your own products' },
        { status: 403 }
      )
    }

    // Update product alert settings
    const updatedProduct = await prisma.product.update({
      where: { id: validatedData.productId },
      data: {
        lowStockThreshold: validatedData.lowStockThreshold,
        overstockThreshold: validatedData.overstockThreshold,
        enableStockAlerts: validatedData.enableAlerts,
        updatedAt: new Date(),
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Alert settings updated successfully',
      data: {
        productId: updatedProduct.id,
        lowStockThreshold: updatedProduct.lowStockThreshold,
        overstockThreshold: updatedProduct.overstockThreshold,
        enableStockAlerts: updatedProduct.enableStockAlerts,
      },
    })
  } catch (error) {
    console.error('Error updating alert settings:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid alert settings data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update alert settings' },
      { status: 500 }
    )
  }
}

// POST /api/inventory/alerts - Bulk update alert thresholds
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
    const validatedData = bulkAlertSchema.parse(body)

    // Build where clause for products
    const where: any = {}

    // Role-based filtering
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    } else if (validatedData.vendorId && session.user.role === 'ADMIN') {
      where.vendorId = validatedData.vendorId
    } else if (session.user.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Insufficient permissions for bulk update' },
        { status: 403 }
      )
    }

    // Update all products matching the criteria
    const updateResult = await prisma.product.updateMany({
      where,
      data: {
        lowStockThreshold: validatedData.lowStockThreshold,
        overstockThreshold: validatedData.overstockThreshold,
        enableStockAlerts: true,
        updatedAt: new Date(),
      },
    })

    return NextResponse.json({
      success: true,
      message: `Alert settings updated for ${updateResult.count} products`,
      data: {
        updatedCount: updateResult.count,
        lowStockThreshold: validatedData.lowStockThreshold,
        overstockThreshold: validatedData.overstockThreshold,
      },
    })
  } catch (error) {
    console.error('Error bulk updating alert settings:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid bulk update data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to bulk update alert settings' },
      { status: 500 }
    )
  }
}

