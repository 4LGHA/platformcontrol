import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';
import { stripe } from '@/lib/stripe';
import { subscriptionPlans } from '@/lib/stripe';

// Validation schemas
const createSubscriptionSchema = z.object({
  planId: z.string().min(1, 'Plan ID is required'),
  paymentMethodId: z.string().min(1, 'Payment method ID is required'),
});

const querySchema = z.object({
  status: z.enum(['active', 'canceled', 'past_due', 'incomplete']).optional(),
  planId: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

// GET /api/payments/subscriptions - Get user's subscriptions
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    let whereClause: any = {};

    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (session.user.role === 'ADMIN') {
      // Admin can see all subscriptions
    } else {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Apply filters
    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.planId) {
      whereClause.planId = query.planId;
    }

    // Get subscriptions with pagination
    const [subscriptions, total] = await Promise.all([
      prisma.subscription.findMany({
        where: whereClause,
        include: {
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.subscription.count({ where: whereClause }),
    ]);

    // Enrich with plan details
    const enrichedSubscriptions = subscriptions.map(subscription => {
      const plan = subscriptionPlans.find(p => p.id === subscription.planId);
      return {
        ...subscription,
        plan: plan || null,
      };
    });

    return NextResponse.json({
      subscriptions: enrichedSubscriptions,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    });

  } catch (error) {
    console.error('Error fetching subscriptions:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/payments/subscriptions - Create new subscription
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only vendors can create subscriptions
    if (session.user.role !== 'VENDOR') {
      return NextResponse.json({ error: 'Only vendors can create subscriptions' }, { status: 403 });
    }

    const body = await request.json();
    const data = createSubscriptionSchema.parse(body);

    // Validate plan exists
    const plan = subscriptionPlans.find(p => p.id === data.planId);
    if (!plan) {
      return NextResponse.json({ error: 'Invalid plan ID' }, { status: 400 });
    }

    // Check if vendor already has an active subscription
    const existingSubscription = await prisma.subscription.findFirst({
      where: {
        vendorId: session.user.id,
        status: 'ACTIVE',
      },
    });

    if (existingSubscription) {
      return NextResponse.json({ 
        error: 'You already have an active subscription. Cancel it first to create a new one.' 
      }, { status: 400 });
    }

    // Get or create Stripe customer
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, name: true, stripeCustomerId: true }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let stripeCustomerId = user.stripeCustomerId;
    
    if (!stripeCustomerId) {
      const stripeCustomer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: {
          userId: session.user.id,
          role: session.user.role,
        },
      });
      
      stripeCustomerId = stripeCustomer.id;
      
      // Update user with Stripe customer ID
      await prisma.user.update({
        where: { id: session.user.id },
        data: { stripeCustomerId },
      });
    }

    // Attach payment method to customer
    await stripe.paymentMethods.attach(data.paymentMethodId, {
      customer: stripeCustomerId,
    });

    // Set as default payment method
    await stripe.customers.update(stripeCustomerId, {
      invoice_settings: {
        default_payment_method: data.paymentMethodId,
      },
    });

    // Create Stripe subscription
    const stripeSubscription = await stripe.subscriptions.create({
      customer: stripeCustomerId,
      items: [
        {
          price: plan.stripePriceId,
        },
      ],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: {
        vendorId: session.user.id,
        planId: data.planId,
      },
    });

    // Create subscription record in database
    const subscription = await prisma.subscription.create({
      data: {
        vendorId: session.user.id,
        planId: data.planId,
        status: stripeSubscription.status === 'active' ? 'ACTIVE' : 'INCOMPLETE',
        stripeSubscriptionId: stripeSubscription.id,
        stripeCustomerId,
        currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
        currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
        metadata: JSON.stringify({
          stripePriceId: plan.stripePriceId,
          commissionRate: plan.commissionRate,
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

    // Get client secret for payment confirmation if needed
    let clientSecret = null;
    if (stripeSubscription.status === 'incomplete') {
      const latestInvoice = stripeSubscription.latest_invoice as any;
      if (latestInvoice?.payment_intent) {
        clientSecret = latestInvoice.payment_intent.client_secret;
      }
    }

    return NextResponse.json({
      subscription: {
        ...subscription,
        plan,
      },
      clientSecret,
      status: stripeSubscription.status,
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating subscription:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid subscription data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}