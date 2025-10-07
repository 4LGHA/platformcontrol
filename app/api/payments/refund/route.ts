import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import { createRefund } from '@/lib/stripe'
import { z } from 'zod'

const refundPaymentSchema = z.object({
  paymentId: z.string().min(1, 'Payment ID is required'),
  amount: z.number().positive().optional(),
  reason: z.enum(['duplicate', 'fraudulent', 'requested_by_customer']).optional(),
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
    const validatedData = refundPaymentSchema.parse(body)

    // Find the payment record
    const payment = await prisma.payment.findFirst({
      where: {
        id: validatedData.paymentId,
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
        refunds: true,
      },
    })

    if (!payment) {
      return NextResponse.json(
        { error: 'Payment not found' },
        { status: 404 }
      )
    }

    // Check authorization - only admin or vendor can refund
    const userRole = session.user.role
    const isVendor = payment.order.items.some(item => 
      item.product.vendorId === session.user.id
    )

    if (userRole !== 'ADMIN' && !isVendor) {
      return NextResponse.json(
        { error: 'Not authorized to refund this payment' },
        { status: 403 }
      )
    }

    // Check if payment can be refunded
    if (payment.status !== 'COMPLETED') {
      return NextResponse.json(
        { error: 'Only completed payments can be refunded' },
        { status: 400 }
      )
    }

    // Calculate refund amount
    const refundAmount = validatedData.amount || payment.amount
    const totalRefunded = payment.refunds.reduce((sum, refund) => 
      refund.status === 'COMPLETED' ? sum + refund.amount : sum, 0
    )
    const availableForRefund = payment.amount - totalRefunded

    if (refundAmount > availableForRefund) {
      return NextResponse.json(
        { error: `Refund amount exceeds available amount. Available: $${availableForRefund}` },
        { status: 400 }
      )
    }

    // Create refund with Stripe
    const stripeRefund = await createRefund(
      payment.stripePaymentIntentId!,
      refundAmount,
      validatedData.reason
    )

    // Create refund record in database
    const refund = await prisma.$transaction(async (tx) => {
      // Create refund record
      const newRefund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amount: refundAmount,
          reason: validatedData.reason || 'requested_by_customer',
          status: stripeRefund.status === 'succeeded' ? 'COMPLETED' : 'PENDING',
          stripeRefundId: stripeRefund.id,
          processedBy: session.user.id,
        },
      })

      // Update order status if fully refunded
      const newTotalRefunded = totalRefunded + refundAmount
      if (newTotalRefunded >= payment.amount) {
        await tx.order.update({
          where: { id: payment.orderId },
          data: { status: 'REFUNDED' },
        })

        // Restore product stock
        for (const item of payment.order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: {
              stock: {
                increment: item.quantity,
              },
            },
          })
        }
      }

      // Create notification
      await tx.notification.create({
        data: {
          userId: payment.order.customerId,
          type: 'REFUND_PROCESSED',
          title: 'Refund Processed',
          message: `A refund of $${refundAmount} has been processed for order #${payment.order.orderNumber}.`,
          data: {
            orderId: payment.orderId,
            orderNumber: payment.order.orderNumber,
            refundAmount,
            refundId: newRefund.id,
          },
        },
      })

      // Update vendor transactions
      for (const item of payment.order.items) {
        const itemRefundAmount = (item.price * item.quantity * refundAmount) / payment.amount
        
        await tx.transaction.updateMany({
          where: {
            orderId: payment.orderId,
            productId: item.productId,
            status: 'COMPLETED',
          },
          data: {
            refundAmount: itemRefundAmount,
            status: newTotalRefunded >= payment.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          },
        })
      }

      return newRefund
    })

    return NextResponse.json({
      success: true,
      message: 'Refund processed successfully',
      data: {
        refundId: refund.id,
        paymentId: payment.id,
        orderId: payment.orderId,
        amount: refundAmount,
        status: refund.status,
        stripeRefundId: stripeRefund.id,
      },
    })
  } catch (error) {
    console.error('Error processing refund:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to process refund' },
      { status: 500 }
    )
  }
}

