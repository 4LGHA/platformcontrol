import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { createPaymentIntent, calculateApplicationFee } from '@/lib/stripe'
import { z } from 'zod'

const createPaymentIntentSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  amount: z.number().positive('Amount must be positive'),
  currency: z.string().default('usd'),
  metadata: z.record(z.string()).optional(),
})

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
    const validatedData = createPaymentIntentSchema.parse(body)

    // Verify the order exists and belongs to the user
    const order = await prisma.order.findFirst({
      where: {
        id: validatedData.orderId,
        customerId: session.user.id,
        status: 'PENDING',
      },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found or not accessible' },
        { status: 404 }
      )
    }

    // Verify the amount matches the order total
    if (Math.abs(order.totalAmount - validatedData.amount) > 0.01) {
      return NextResponse.json(
        { error: 'Amount mismatch with order total' },
        { status: 400 }
      )
    }

    // Calculate platform fee
    const applicationFee = calculateApplicationFee(validatedData.amount)

    // Create payment intent with Stripe
    const paymentIntent = await createPaymentIntent(
      validatedData.amount,
      validatedData.currency,
      {
        orderId: validatedData.orderId,
        customerId: session.user.id,
        applicationFee: applicationFee.toString(),
        ...validatedData.metadata,
      }
    )

    // Create payment record in database
    const payment = await prisma.payment.create({
      data: {
        orderId: validatedData.orderId,
        amount: validatedData.amount,
        currency: validatedData.currency.toUpperCase(),
        status: 'PENDING',
        method: 'STRIPE',
        stripePaymentIntentId: paymentIntent.id,
        platformFee: applicationFee,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
        paymentId: payment.id,
        amount: validatedData.amount,
        currency: validatedData.currency,
        applicationFee,
      },
    })
  } catch (error) {
    console.error('Error creating payment intent:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to create payment intent' },
      { status: 500 }
    )
  }
}

