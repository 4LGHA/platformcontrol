import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const supplierUpdateSchema = z.object({
  name: z.string().min(1, 'Supplier name is required').optional(),
  email: z.string().email('Valid email is required').optional(),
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
  isActive: z.boolean().optional(),
})

// GET /api/inventory/suppliers/[id] - Get specific supplier
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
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

    const supplierId = params.id

    // Build where clause with role-based filtering
    const where: any = { id: supplierId }
    
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    }

    const supplier = await prisma.supplier.findFirst({
      where,
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
          },
        },
        stockMovements: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
              },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 10, // Last 10 orders
        },
        _count: {
          select: {
            stockMovements: true,
          },
        },
      },
    })

    if (!supplier) {
      return NextResponse.json(
        { error: 'Supplier not found' },
        { status: 404 }
      )
    }

    // Calculate supplier statistics
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const [recentOrders, totalValue] = await Promise.all([
      prisma.stockMovement.count({
        where: {
          supplierId: supplier.id,
          createdAt: {
            gte: thirtyDaysAgo,
          },
        },
      }),
      prisma.stockMovement.aggregate({
        where: {
          supplierId: supplier.id,
          cost: { not: null },
        },
        _sum: {
          cost: true,
        },
      }),
    ])

    return NextResponse.json({
      success: true,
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
        recentOrders: supplier.stockMovements,
        statistics: {
          totalOrders: supplier._count.stockMovements,
          recentOrders,
          totalValue: totalValue._sum.cost || 0,
        },
        createdAt: supplier.createdAt,
        updatedAt: supplier.updatedAt,
      },
    })
  } catch (error) {
    console.error('Error fetching supplier:', error)
    return NextResponse.json(
      { error: 'Failed to fetch supplier' },
      { status: 500 }
    )
  }
}

// PUT /api/inventory/suppliers/[id] - Update supplier
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    // Only vendors and admins can update suppliers
    if (!['VENDOR', 'ADMIN'].includes(session.user.role)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      )
    }

    const supplierId = params.id
    const body = await request.json()
    const validatedData = supplierUpdateSchema.parse(body)

    // Check if supplier exists and user has permission
    const where: any = { id: supplierId }
    
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    }

    const existingSupplier = await prisma.supplier.findFirst({ where })

    if (!existingSupplier) {
      return NextResponse.json(
        { error: 'Supplier not found' },
        { status: 404 }
      )
    }

    // Check if email is being changed and if it conflicts with another supplier
    if (validatedData.email && validatedData.email !== existingSupplier.email) {
      const emailConflict = await prisma.supplier.findFirst({
        where: {
          email: validatedData.email,
          vendorId: existingSupplier.vendorId,
          id: { not: supplierId },
        },
      })

      if (emailConflict) {
        return NextResponse.json(
          { error: 'Another supplier with this email already exists' },
          { status: 409 }
        )
      }
    }

    // Update supplier
    const updatedSupplier = await prisma.supplier.update({
      where: { id: supplierId },
      data: {
        ...validatedData,
        updatedAt: new Date(),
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
      message: 'Supplier updated successfully',
      data: {
        id: updatedSupplier.id,
        name: updatedSupplier.name,
        email: updatedSupplier.email,
        phone: updatedSupplier.phone,
        address: updatedSupplier.address,
        city: updatedSupplier.city,
        state: updatedSupplier.state,
        zipCode: updatedSupplier.zipCode,
        country: updatedSupplier.country,
        contactPerson: updatedSupplier.contactPerson,
        website: updatedSupplier.website,
        taxId: updatedSupplier.taxId,
        paymentTerms: updatedSupplier.paymentTerms,
        notes: updatedSupplier.notes,
        isActive: updatedSupplier.isActive,
        vendor: updatedSupplier.vendor,
        updatedAt: updatedSupplier.updatedAt,
      },
    })
  } catch (error) {
    console.error('Error updating supplier:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid supplier data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update supplier' },
      { status: 500 }
    )
  }
}

// DELETE /api/inventory/suppliers/[id] - Delete supplier
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    // Only vendors and admins can delete suppliers
    if (!['VENDOR', 'ADMIN'].includes(session.user.role)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      )
    }

    const supplierId = params.id

    // Check if supplier exists and user has permission
    const where: any = { id: supplierId }
    
    if (session.user.role === 'VENDOR') {
      where.vendorId = session.user.id
    }

    const supplier = await prisma.supplier.findFirst({
      where,
      include: {
        _count: {
          select: {
            stockMovements: true,
          },
        },
      },
    })

    if (!supplier) {
      return NextResponse.json(
        { error: 'Supplier not found' },
        { status: 404 }
      )
    }

    // Check if supplier has associated stock movements
    if (supplier._count.stockMovements > 0) {
      return NextResponse.json(
        { 
          error: 'Cannot delete supplier with existing stock movements. Consider deactivating instead.',
          hasMovements: true,
          movementCount: supplier._count.stockMovements,
        },
        { status: 409 }
      )
    }

    // Delete supplier
    await prisma.supplier.delete({
      where: { id: supplierId },
    })

    return NextResponse.json({
      success: true,
      message: 'Supplier deleted successfully',
    })
  } catch (error) {
    console.error('Error deleting supplier:', error)
    return NextResponse.json(
      { error: 'Failed to delete supplier' },
      { status: 500 }
    )
  }
}