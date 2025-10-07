import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { prisma } from '@/lib/database'
import { verifyWebhookSignature } from '@/lib/stripe'
import Stripe from 'stripe'

export async function POST(request: NextRequest) {
  try {
    const body = await request.text()
    const headersList = headers()
    const signature = headersList.get('stripe-signature')

    if (!signature) {
      return NextResponse.json(
        { error: 'Missing stripe-signature header' },
        { status: 400 }
      )
    }

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
    if (!webhookSecret) {
      console.error('STRIPE_WEBHOOK_SECRET is not configured')
      return NextResponse.json(
        { error: 'Webhook secret not configured' },
        { status: 500 }
      )
    }

    // Verify webhook signature
    let event: Stripe.Event
    try {
      event = verifyWebhookSignature(body, signature, webhookSecret)
    } catch (error) {
      console.error('Webhook signature verification failed:', error)
      return NextResponse.json(
        { error: 'Invalid signature' },
        { status: 400 }
      )
    }

    // Handle the event
    switch (event.type) {
      case 'payment_intent.succeeded':
        await handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent)
        break

      case 'payment_intent.payment_failed':
        await handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent)
        break

      case 'charge.dispute.created':
        await handleChargeDisputeCreated(event.data.object as Stripe.Dispute)
        break

      case 'refund.created':
        await handleRefundCreated(event.data.object as Stripe.Refund)
        break

      case 'refund.updated':
        await handleRefundUpdated(event.data.object as Stripe.Refund)
        break

      default:
        console.log(`Unhandled event type: ${event.type}`)
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Webhook error:', error)
    return NextResponse.json(
      { error: 'Webhook handler failed' },
      { status: 500 }
    )
  }
}

async function handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent) {
  try {
    const payment = await prisma.payment.findFirst({
      where: {
        stripePaymentIntentId: paymentIntent.id,
      },
      include: {
        order: {
          include: {
            items: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    })

    if (!payment) {
      console.error(`Payment not found for PaymentIntent: ${paymentIntent.id}`)
      return
    }

    if (payment.status === 'COMPLETED') {
      console.log(`Payment already processed: ${payment.id}`)
      return
    }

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

      // Create notification
      await tx.notification.create({
        data: {
          userId: payment.order.customerId,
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

    console.log(`Payment processed successfully: ${payment.id}`)
  } catch (error) {
    console.error('Error handling payment_intent.succeeded:', error)
  }
}

async function handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent) {
  try {
    const payment = await prisma.payment.findFirst({
      where: {
        stripePaymentIntentId: paymentIntent.id,
      },
      include: {
        order: true,
      },
    })

    if (!payment) {
      console.error(`Payment not found for PaymentIntent: ${paymentIntent.id}`)
      return
    }

    await prisma.$transaction(async (tx) => {
      // Update payment status
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          failureReason: paymentIntent.last_payment_error?.message || 'Payment failed',
        },
      })

      // Create notification
      await tx.notification.create({
        data: {
          userId: payment.order.customerId,
          type: 'PAYMENT_FAILED',
          title: 'Payment Failed',
          message: `Payment for order #${payment.order.orderNumber} has failed. Please try again.`,
          data: {
            orderId: payment.orderId,
            orderNumber: payment.order.orderNumber,
            amount: payment.amount,
            reason: paymentIntent.last_payment_error?.message,
          },
        },
      })
    })

    console.log(`Payment failed: ${payment.id}`)
  } catch (error) {
    console.error('Error handling payment_intent.payment_failed:', error)
  }
}

async function handleChargeDisputeCreated(dispute: Stripe.Dispute) {
  try {
    const payment = await prisma.payment.findFirst({
      where: {
        stripePaymentIntentId: dispute.payment_intent as string,
      },
      include: {
        order: true,
      },
    })

    if (!payment) {
      console.error(`Payment not found for dispute: ${dispute.id}`)
      return
    }

    await prisma.$transaction(async (tx) => {
      // Create dispute record
      await tx.dispute.create({
        data: {
          paymentId: payment.id,
          stripeDisputeId: dispute.id,
          amount: dispute.amount / 100, // Convert from cents
          reason: dispute.reason,
          status: 'OPEN',
          evidence: dispute.evidence || {},
        },
      })

      // Create notification for admin
      await tx.notification.create({
        data: {
          userId: payment.order.customerId,
          type: 'DISPUTE_CREATED',
          title: 'Payment Dispute',
          message: `A dispute has been created for order #${payment.order.orderNumber}. Amount: $${dispute.amount / 100}`,
          data: {
            orderId: payment.orderId,
            orderNumber: payment.order.orderNumber,
            disputeId: dispute.id,
            amount: dispute.amount / 100,
            reason: dispute.reason,
          },
        },
      })
    })

    console.log(`Dispute created: ${dispute.id}`)
  } catch (error) {
    console.error('Error handling charge.dispute.created:', error)
  }
}

async function handleRefundCreated(refund: Stripe.Refund) {
  try {
    // Update refund status in database
    await prisma.refund.updateMany({
      where: {
        stripeRefundId: refund.id,
      },
      data: {
        status: refund.status === 'succeeded' ? 'COMPLETED' : 'PENDING',
      },
    })

    console.log(`Refund created: ${refund.id}`)
  } catch (error) {
    console.error('Error handling refund.created:', error)
  }
}

async function handleRefundUpdated(refund: Stripe.Refund) {
  try {
    // Update refund status in database
    await prisma.refund.updateMany({
      where: {
        stripeRefundId: refund.id,
      },
      data: {
        status: refund.status === 'succeeded' ? 'COMPLETED' : 
               refund.status === 'failed' ? 'FAILED' : 'PENDING',
      },
    })

    console.log(`Refund updated: ${refund.id}`)
  } catch (error) {
    console.error('Error handling refund.updated:', error)
  }
}
