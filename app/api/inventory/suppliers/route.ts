import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const supplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zipCode: z.string().optional(),
  country: z.string().optional(),
  contactPerson: z.string().optional(),
  website: z.string().url().optional().or(z.literal('')),
  taxId: z.string().optional(),
  paymentTerms: z.string().optional(),
  notes: z.string().optional(),
  isActive: z.boolean().optional().default(true),
})

const suppliersQuerySchema = z.object({
  search: z.string().optional(),
  isActive: z.boolean().optional(),
  page: z.string().transform(val => parseInt(val) || 1),
  limit: z.string().transform(val => Math.min(parseInt(val) || 20, 100)),
  sortBy: z.enum(['name', 'email', 'createdAt', 'updatedAt']).optional().default('name'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
})

// GET /api/inventory/suppliers - Get suppliers
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    // Only vendors and admins can access suppliers
    if (!['VENDOR', 'ADMIN'].includes(session.user.role)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    const validatedQuery = suppliersQuerySchema.parse(queryParams)

    const { page, limit, search, isActive, sortBy, sortOrder } = validatedQuery
    const skip = (page - 1) * limit

    // Build where clause
    const where: any = {}

    // Role-based filtering - vendors can only see their own suppliers
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { contactPerson: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (isActive !== undefined) {
      where.isActive = isActive
    }

    // Get suppliers with related data
    const [suppliers, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        include: {
          vendor: {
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
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
      prisma.supplier.count({ where }),
    ])

    // Get supplier statistics
    const stats = await getSupplierStats(session.user.id, session.user.role)

    return NextResponse.json({
      success: true,
      data: {
        suppliers: suppliers.map(supplier => ({
          id: supplier.id,
          name: supplier.name,
          email: supplier.email,
          phone: supplier.phone,
          address: supplier.address,
          city: supplier.city,
          state: supplier.state,
          zipCode: supplier.zipCode,
          country: supplier.country,
          contactPerson: supplier.contactPerson,
          website: supplier.website,
          taxId: supplier.taxId,
          paymentTerms: supplier.paymentTerms,
          notes: supplier.notes,
          isActive: supplier.isActive,
          vendor: supplier.vendor,
          totalOrders: supplier._count.stockMovements,
          createdAt: supplier.createdAt,
          updatedAt: supplier.updatedAt,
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
    console.error('Error fetching suppliers:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to fetch suppliers' },
      { status: 500 }
    )
  }
}

// POST /api/inventory/suppliers - Create new supplier
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    // Only vendors and admins can create suppliers
    if (!['VENDOR', 'ADMIN'].includes(session.user.role)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const validatedData = supplierSchema.parse(body)

    // Check if supplier with same email already exists for this vendor
    const vendorId = session.user.role === 'VENDOR' ? session.user.id : validatedData.vendorId
    
    const existingSupplier = await prisma.supplier.findFirst({
      where: {
        email: validatedData.email,
        vendorId: vendorId,
      },
    })

    if (existingSupplier) {
      return NextResponse.json(
        { error: 'Supplier with this email already exists' },
        { status: 409 }
      )
    }

    // Create supplier
    const supplier = await prisma.supplier.create({
      data: {
        ...validatedData,
        vendorId: vendorId,
      },
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Supplier created successfully',
      data: {
        id: supplier.id,
        name: supplier.name,
        email: supplier.email,
        phone: supplier.phone,
        address: supplier.address,
        city: supplier.city,
        state: supplier.state,
        zipCode: supplier.zipCode,
        country: supplier.country,
        contactPerson: supplier.contactPerson,
        website: supplier.website,
        taxId: supplier.taxId,
        paymentTerms: supplier.paymentTerms,
        notes: supplier.notes,
        isActive: supplier.isActive,
        vendor: supplier.vendor,
        createdAt: supplier.createdAt,
      },
    })
  } catch (error) {
    console.error('Error creating supplier:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid supplier data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to create supplier' },
      { status: 500 }
    )
  }
}

// Helper function to get supplier statistics
async function getSupplierStats(userId: string, userRole: string) {
  try {
    const where: any = {}
    
    if (userRole === 'VENDOR') {
      where.vendorId = userId
    }

    const [totalSuppliers, activeSuppliers, recentOrders] = await Promise.all([
      prisma.supplier.count({ where }),
      prisma.supplier.count({
        where: {
          ...where,
          isActive: true,
        },
      }),
      prisma.stockMovement.count({
        where: {
          supplierId: { not: null },
          createdAt: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
          },
          ...(userRole === 'VENDOR' && {
            product: {
              vendorId: userId,
            },
          }),
        },
      }),
    ])

    return {
      totalSuppliers,
      activeSuppliers,
      inactiveSuppliers: totalSuppliers - activeSuppliers,
      recentOrders,
    }
  } catch (error) {
    console.error('Error calculating supplier stats:', error)
    return {
      totalSuppliers: 0,
      activeSuppliers: 0,
      inactiveSuppliers: 0,
      recentOrders: 0,
    }
  }
}

