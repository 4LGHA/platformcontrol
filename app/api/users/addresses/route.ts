import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { z } from 'zod'

const createAddressSchema = z.object({
  type: z.enum(['BILLING', 'SHIPPING']),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  company: z.string().optional(),
  address1: z.string().min(1, 'Address is required'),
  address2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State is required'),
  postalCode: z.string().min(1, 'Postal code is required'),
  country: z.string().min(1, 'Country is required'),
  isDefault: z.boolean().default(false),
})

const updateAddressSchema = createAddressSchema.partial()

// GET /api/users/addresses - Get user's addresses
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
    const type = searchParams.get('type') as 'BILLING' | 'SHIPPING' | null

    const where: any = {
      userId: session.user.id,
    }

    if (type) {
      where.type = type
    }

    const addresses = await prisma.address.findMany({
      where,
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
      ],
    })

    return NextResponse.json({
      success: true,
      data: addresses,
    })
  } catch (error) {
    console.error('Error fetching addresses:', error)
    return NextResponse.json(
      { error: 'Failed to fetch addresses' },
      { status: 500 }
    )
  }
}

// POST /api/users/addresses - Create new address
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
    const validatedData = createAddressSchema.parse(body)

    const address = await prisma.$transaction(async (tx) => {
      // If this is set as default, unset other default addresses of the same type
      if (validatedData.isDefault) {
        await tx.address.updateMany({
          where: {
            userId: session.user.id,
            type: validatedData.type,
            isDefault: true,
          },
          data: {
            isDefault: false,
          },
        })
      }

      // Create the new address
      return await tx.address.create({
        data: {
          userId: session.user.id,
          ...validatedData,
        },
      })
    })

    return NextResponse.json({
      success: true,
      message: 'Address created successfully',
      data: address,
    }, { status: 201 })
  } catch (error) {
    console.error('Error creating address:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid address data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to create address' },
      { status: 500 }
    )
  }
}

