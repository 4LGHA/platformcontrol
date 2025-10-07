import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';
import { subscriptionPlans } from '@/lib/stripe';

// Validation schemas
const updateSubscriptionSchema = z.object({
  planId: z.string().min(1, 'Plan ID is required').optional(),
  paymentMethodId: z.string().min(1, 'Payment method ID is required').optional(),
});

// GET /api/payments/subscriptions/[id] - Get specific subscription
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const subscriptionId = params.id;

    // Build where clause based on user role
    let whereClause: any = { id: subscriptionId };

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const subscription = await prisma.subscription.findFirst({
      where: whereClause,
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
          }
        }
      }
    });

    if (!subscription) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    // Get plan details
    const plan = subscriptionPlans.find(p => p.id === subscription.planId);

    // Get Stripe subscription details
    let stripeSubscription = null;
    if (subscription.stripeSubscriptionId) {
      try {
        stripeSubscription = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId);
      } catch (error) {
        console.error('Error fetching Stripe subscription:', error);
      }
    }

    return NextResponse.json({
      subscription: {
        ...subscription,
        plan: plan || null,
        stripeDetails: stripeSubscription,
      },
    });

  } catch (error) {
    console.error('Error fetching subscription:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/payments/subscriptions/[id] - Update subscription
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const subscriptionId = params.id;
    const body = await request.json();
    const data = updateSubscriptionSchema.parse(body);

    // Build where clause based on user role
    let whereClause: any = { id: subscriptionId };

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const subscription = await prisma.subscription.findFirst({
      where: whereClause,
    });

    if (!subscription) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    // Check if subscription is active
    if (subscription.status !== 'ACTIVE') {
      return NextResponse.json({ 
        error: 'Can only update active subscriptions' 
      }, { status: 400 });
    }

    let updatedSubscription = subscription;

    // Update plan if provided
    if (data.planId && data.planId !== subscription.planId) {
      const newPlan = subscriptionPlans.find(p => p.id === data.planId);
      if (!newPlan) {
        return NextResponse.json({ error: 'Invalid plan ID' }, { status: 400 });
      }

      // Update Stripe subscription
      if (subscription.stripeSubscriptionId) {
        const stripeSubscription = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId);
        
        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          items: [{
            id: stripeSubscription.items.data[0].id,
            price: newPlan.stripePriceId,
          }],
          proration_behavior: 'create_prorations',
        });
      }

      // Update database
      updatedSubscription = await prisma.subscription.update({
        where: { id: subscriptionId },
        data: {
          planId: data.planId,
          metadata: JSON.stringify({
            stripePriceId: newPlan.stripePriceId,
            commissionRate: newPlan.commissionRate,
          }),
        },
        include: {
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            }
          }
        }
      });
    }

    // Update payment method if provided
    if (data.paymentMethodId) {
      if (subscription.stripeCustomerId) {
        // Attach new payment method
        await stripe.paymentMethods.attach(data.paymentMethodId, {
          customer: subscription.stripeCustomerId,
        });

        // Set as default payment method
        await stripe.customers.update(subscription.stripeCustomerId, {
          invoice_settings: {
            default_payment_method: data.paymentMethodId,
          },
        });

        // Update subscription's default payment method
        if (subscription.stripeSubscriptionId) {
          await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
            default_payment_method: data.paymentMethodId,
          });
        }
      }
    }

    // Get updated plan details
    const plan = subscriptionPlans.find(p => p.id === updatedSubscription.planId);

    return NextResponse.json({
      subscription: {
        ...updatedSubscription,
        plan: plan || null,
      },
    });

  } catch (error) {
    console.error('Error updating subscription:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid subscription data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/payments/subscriptions/[id] - Cancel subscription
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const subscriptionId = params.id;

    // Build where clause based on user role
    let whereClause: any = { id: subscriptionId };

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const subscription = await prisma.subscription.findFirst({
      where: whereClause,
    });

    if (!subscription) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    // Check if subscription is already canceled
    if (subscription.status === 'CANCELED') {
      return NextResponse.json({ 
        error: 'Subscription is already canceled' 
      }, { status: 400 });
    }

    // Cancel Stripe subscription
    if (subscription.stripeSubscriptionId) {
      await stripe.subscriptions.cancel(subscription.stripeSubscriptionId);
    }

    // Update database
    const canceledSubscription = await prisma.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: 'CANCELED',
        canceledAt: new Date(),
      },
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
          }
        }
      }
    });

    // Get plan details
    const plan = subscriptionPlans.find(p => p.id === canceledSubscription.planId);

    return NextResponse.json({
      subscription: {
        ...canceledSubscription,
        plan: plan || null,
      },
      message: 'Subscription canceled successfully',
    });

  } catch (error) {
    console.error('Error canceling subscription:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}