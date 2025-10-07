import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const updateAddressSchema = z.object({
  type: z.enum(['BILLING', 'SHIPPING']).optional(),
  firstName: z.string().min(1, 'First name is required').optional(),
  lastName: z.string().min(1, 'Last name is required').optional(),
  company: z.string().optional(),
  address1: z.string().min(1, 'Address is required').optional(),
  address2: z.string().optional(),
  city: z.string().min(1, 'City is required').optional(),
  state: z.string().min(1, 'State is required').optional(),
  postalCode: z.string().min(1, 'Postal code is required').optional(),
  country: z.string().min(1, 'Country is required').optional(),
  isDefault: z.boolean().optional(),
})

// GET /api/users/addresses/[id] - Get specific address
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

    const address = await prisma.address.findFirst({
      where: {
        id: params.id,
        userId: session.user.id,
      },
    })

    if (!address) {
      return NextResponse.json(
        { error: 'Address not found' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: address,
    })
  } catch (error) {
    console.error('Error fetching address:', error)
    return NextResponse.json(
      { error: 'Failed to fetch address' },
      { status: 500 }
    )
  }
}

// PUT /api/users/addresses/[id] - Update address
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

    const body = await request.json()
    const validatedData = updateAddressSchema.parse(body)

    // Check if address exists and belongs to user
    const existingAddress = await prisma.address.findFirst({
      where: {
        id: params.id,
        userId: session.user.id,
      },
    })

    if (!existingAddress) {
      return NextResponse.json(
        { error: 'Address not found' },
        { status: 404 }
      )
    }

    const updatedAddress = await prisma.$transaction(async (tx) => {
      // If setting as default, unset other default addresses of the same type
      if (validatedData.isDefault) {
        const addressType = validatedData.type || existingAddress.type
        await tx.address.updateMany({
          where: {
            userId: session.user.id,
            type: addressType,
            isDefault: true,
            id: { not: params.id },
          },
          data: {
            isDefault: false,
          },
        })
      }

      // Update the address
      return await tx.address.update({
        where: { id: params.id },
        data: validatedData,
      })
    })

    return NextResponse.json({
      success: true,
      message: 'Address updated successfully',
      data: updatedAddress,
    })
  } catch (error) {
    console.error('Error updating address:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid address data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to update address' },
      { status: 500 }
    )
  }
}

// DELETE /api/users/addresses/[id] - Delete address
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

    // Check if address exists and belongs to user
    const existingAddress = await prisma.address.findFirst({
      where: {
        id: params.id,
        userId: session.user.id,
      },
    })

    if (!existingAddress) {
      return NextResponse.json(
        { error: 'Address not found' },
        { status: 404 }
      )
    }

    // Check if this address is used in any pending orders
    const pendingOrders = await prisma.order.findFirst({
      where: {
        customerId: session.user.id,
        OR: [
          { billingAddressId: params.id },
          { shippingAddressId: params.id },
        ],
        status: {
          in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'],
        },
      },
    })

    if (pendingOrders) {
      return NextResponse.json(
        { error: 'Cannot delete address that is used in pending orders' },
        { status: 400 }
      )
    }

    await prisma.$transaction(async (tx) => {
      // Delete the address
      await tx.address.delete({
        where: { id: params.id },
      })

      // If this was the default address, set another address as default
      if (existingAddress.isDefault) {
        const nextAddress = await tx.address.findFirst({
          where: {
            userId: session.user.id,
            type: existingAddress.type,
          },
          orderBy: { createdAt: 'desc' },
        })

        if (nextAddress) {
          await tx.address.update({
            where: { id: nextAddress.id },
            data: { isDefault: true },
          })
        }
      }
    })

    return NextResponse.json({
      success: true,
      message: 'Address deleted successfully',
    })
  } catch (error) {
    console.error('Error deleting address:', error)
    return NextResponse.json(
      { error: 'Failed to delete address' },
      { status: 500 }
    )
  }
}