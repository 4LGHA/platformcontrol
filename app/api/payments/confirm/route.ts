import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { retrievePaymentIntent } from '@/lib/stripe'
import { z } from 'zod'

const confirmPaymentSchema = z.object({
  paymentIntentId: z.string().min(1, 'Payment Intent ID is required'),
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
    const validatedData = confirmPaymentSchema.parse(body)

    // Retrieve payment intent from Stripe
    const paymentIntent = await retrievePaymentIntent(validatedData.paymentIntentId)

    if (!paymentIntent) {
      return NextResponse.json(
        { error: 'Payment intent not found' },
        { status: 404 }
      )
    }

    // Find the payment record in our database
    const payment = await prisma.payment.findFirst({
      where: {
        stripePaymentIntentId: validatedData.paymentIntentId,
      },
      include: {
        order: {
          include: {
            items: {
              include: {
                product: {
                  include: {
                    vendor: true,
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!payment) {
      return NextResponse.json(
        { error: 'Payment record not found' },
        { status: 404 }
      )
    }

    // Verify the payment belongs to the current user
    if (payment.order.customerId !== session.user.id) {
      return NextResponse.json(
        { error: 'Payment not accessible' },
        { status: 403 }
      )
    }

    // Check if payment is already processed
    if (payment.status === 'COMPLETED') {
      return NextResponse.json({
        success: true,
        message: 'Payment already processed',
        data: {
          paymentId: payment.id,
          orderId: payment.orderId,
          status: payment.status,
        },
      })
    }

    // Update payment and order status based on Stripe payment intent status
    if (paymentIntent.status === 'succeeded') {
      await prisma.$transaction(async (tx) => {
        // Update payment status
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'COMPLETED',
            processedAt: new Date(),
          },
        })

        // Update order status
        await tx.order.update({
          where: { id: payment.orderId },
          data: {
            status: 'CONFIRMED',
            paidAt: new Date(),
          },
        })

        // Create transaction records for vendors
        for (const item of payment.order.items) {
          const vendorAmount = item.price * item.quantity
          const platformFee = Math.round(vendorAmount * 0.029) // 2.9% platform fee
          const vendorPayout = vendorAmount - platformFee

          await tx.transaction.create({
            data: {
              orderId: payment.orderId,
              vendorId: item.product.vendorId,
              productId: item.productId,
              amount: vendorAmount,
              platformFee,
              vendorAmount: vendorPayout,
              status: 'COMPLETED',
              stripePaymentIntentId: paymentIntent.id,
            },
          })
        }

        // Create notification for order confirmation
        await tx.notification.create({
          data: {
            userId: session.user.id,
            type: 'ORDER_CONFIRMED',
            title: 'Order Confirmed',
            message: `Your order #${payment.order.orderNumber} has been confirmed and payment processed successfully.`,
            data: {
              orderId: payment.orderId,
              orderNumber: payment.order.orderNumber,
              amount: payment.amount,
            },
          },
        })
      })

      return NextResponse.json({
        success: true,
        message: 'Payment confirmed successfully',
        data: {
          paymentId: payment.id,
          orderId: payment.orderId,
          orderNumber: payment.order.orderNumber,
          status: 'COMPLETED',
          amount: payment.amount,
        },
      })
    } else if (paymentIntent.status === 'requires_payment_method') {
      // Payment failed, update status
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          failureReason: 'Payment method declined',
        },
      })

      return NextResponse.json(
        { error: 'Payment failed - payment method declined' },
        { status: 400 }
      )
    } else {
      return NextResponse.json(
        { error: `Payment in unexpected status: ${paymentIntent.status}` },
        { status: 400 }
      )
    }
  } catch (error) {
    console.error('Error confirming payment:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to confirm payment' },
      { status: 500 }
    )
  }
}

