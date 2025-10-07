import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // Clear existing data (in reverse order of dependencies)
  await prisma.analyticsEvent.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.report.deleteMany();
  await prisma.disputeMessage.deleteMany();
  await prisma.dispute.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.subscriptionPlan.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.shippingAddress.deleteMany();
  await prisma.shippingMethod.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.payout.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.productReview.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.userProfile.deleteMany();
  await prisma.account.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
  await prisma.platformSetting.deleteMany();

  console.log('🗑️  Cleared existing data');

  // Create Platform Settings
  const platformSettings = await prisma.platformSetting.createMany({
    data: [
      {
        key: 'site_name',
        value: 'Platform Control & Revenue Management',
        type: 'STRING',
        category: 'general',
        description: 'Site name displayed in the header',
        isPublic: true,
      },
      {
        key: 'commission_rate',
        value: '0.15',
        type: 'NUMBER',
        category: 'finance',
        description: 'Default commission rate (15%)',
        isPublic: false,
      },
      {
        key: 'currency',
        value: 'USD',
        type: 'STRING',
        category: 'finance',
        description: 'Default platform currency',
        isPublic: true,
      },
      {
        key: 'maintenance_mode',
        value: 'false',
        type: 'BOOLEAN',
        category: 'system',
        description: 'Enable maintenance mode',
        isPublic: false,
      },
    ],
  });

  console.log('⚙️  Created platform settings');

  // Create Users with different roles
  const hashedPassword = await bcrypt.hash('password123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@platform.com',
      password: hashedPassword,
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: new Date(),
      profile: {
        create: {
          firstName: 'Admin',
          lastName: 'User',
          phone: '+1-555-0001',
          businessName: 'Platform Administration',
          businessType: 'Technology',
          timezone: 'America/New_York',
          language: 'en',
          currency: 'USD',
        },
      },
    },
  });

  const vendorUser = await prisma.user.create({
    data: {
      email: 'vendor@platform.com',
      password: hashedPassword,
      role: 'VENDOR',
      status: 'ACTIVE',
      emailVerified: new Date(),
      profile: {
        create: {
          firstName: 'John',
          lastName: 'Vendor',
          phone: '+1-555-0002',
          businessName: 'Tech Gadgets Store',
          businessType: 'Electronics Retail',
          taxId: 'EIN-123456789',
          businessAddress: '123 Business St, Tech City, TC 12345',
          businessPhone: '+1-555-0102',
          website: 'https://techgadgets.example.com',
          timezone: 'America/Los_Angeles',
          language: 'en',
          currency: 'USD',
        },
      },
    },
  });

  const customerUser = await prisma.user.create({
    data: {
      email: 'customer@platform.com',
      password: hashedPassword,
      role: 'CUSTOMER',
      status: 'ACTIVE',
      emailVerified: new Date(),
      profile: {
        create: {
          firstName: 'Jane',
          lastName: 'Customer',
          phone: '+1-555-0003',
          timezone: 'America/Chicago',
          language: 'en',
          currency: 'USD',
        },
      },
    },
  });

  const logisticsUser = await prisma.user.create({
    data: {
      email: 'logistics@platform.com',
      password: hashedPassword,
      role: 'LOGISTICS',
      status: 'ACTIVE',
      emailVerified: new Date(),
      profile: {
        create: {
          firstName: 'Mike',
          lastName: 'Logistics',
          phone: '+1-555-0004',
          businessName: 'Fast Shipping Co',
          businessType: 'Logistics',
          timezone: 'America/Denver',
          language: 'en',
          currency: 'USD',
        },
      },
    },
  });

  const financeUser = await prisma.user.create({
    data: {
      email: 'finance@platform.com',
      password: hashedPassword,
      role: 'FINANCE',
      status: 'ACTIVE',
      emailVerified: new Date(),
      profile: {
        create: {
          firstName: 'Sarah',
          lastName: 'Finance',
          phone: '+1-555-0005',
          businessName: 'Platform Finance',
          businessType: 'Financial Services',
          timezone: 'America/New_York',
          language: 'en',
          currency: 'USD',
        },
      },
    },
  });

  console.log('👥 Created users with profiles');

  // Create Categories
  const electronicsCategory = await prisma.category.create({
    data: {
      name: 'Electronics',
      slug: 'electronics',
      description: 'Electronic devices and gadgets',
      image: '/images/categories/electronics.jpg',
      isActive: true,
      sortOrder: 1,
    },
  });

  const smartphonesCategory = await prisma.category.create({
    data: {
      name: 'Smartphones',
      slug: 'smartphones',
      description: 'Mobile phones and accessories',
      image: '/images/categories/smartphones.jpg',
      parentId: electronicsCategory.id,
      isActive: true,
      sortOrder: 1,
    },
  });

  const accessoriesCategory = await prisma.category.create({
    data: {
      name: 'Accessories',
      slug: 'accessories',
      description: 'Phone and electronic accessories',
      image: '/images/categories/accessories.jpg',
      parentId: electronicsCategory.id,
      isActive: true,
      sortOrder: 2,
    },
  });

  console.log('📂 Created categories');

  // Create Subscription Plans
  const basicPlan = await prisma.subscriptionPlan.create({
    data: {
      name: 'Basic Plan',
      description: 'Perfect for small vendors',
      price: 29.99,
      currency: 'USD',
      interval: 'MONTHLY',
      features: JSON.stringify([
        'Up to 50 products',
        'Basic analytics',
        'Email support',
        'Standard commission rate',
      ]),
      limits: JSON.stringify({
        products: 50,
        orders: 100,
        storage: '1GB',
      }),
      stripePriceId: 'price_basic_monthly',
      isActive: true,
    },
  });

  const proPlan = await prisma.subscriptionPlan.create({
    data: {
      name: 'Pro Plan',
      description: 'For growing businesses',
      price: 79.99,
      currency: 'USD',
      interval: 'MONTHLY',
      features: JSON.stringify([
        'Up to 500 products',
        'Advanced analytics',
        'Priority support',
        'Reduced commission rate',
        'Custom branding',
      ]),
      limits: JSON.stringify({
        products: 500,
        orders: 1000,
        storage: '10GB',
      }),
      stripePriceId: 'price_pro_monthly',
      isActive: true,
    },
  });

  console.log('💳 Created subscription plans');

  // Create Vendor Subscription
  await prisma.subscription.create({
    data: {
      userId: vendorUser.id,
      planId: proPlan.id,
      status: 'ACTIVE',
      stripeSubscriptionId: 'sub_test_123456',
      stripeCustomerId: 'cus_test_123456',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
      cancelAtPeriodEnd: false,
    },
  });

  console.log('📋 Created vendor subscription');

  // Create Products
  const products = await Promise.all([
    prisma.product.create({
      data: {
        name: 'Wireless Bluetooth Headphones',
        slug: 'wireless-bluetooth-headphones',
        description: 'High-quality wireless headphones with noise cancellation and 30-hour battery life.',
        shortDescription: 'Premium wireless headphones with noise cancellation',
        sku: 'WBH-001',
        price: 199.99,
        comparePrice: 249.99,
        costPrice: 120.00,
        trackQuantity: true,
        quantity: 50,
        lowStockThreshold: 10,
        weight: 0.8,
        dimensions: JSON.stringify({ length: 20, width: 18, height: 8 }),
        metaTitle: 'Wireless Bluetooth Headphones - Premium Audio',
        metaDescription: 'Experience premium audio quality with our wireless Bluetooth headphones featuring noise cancellation.',
        tags: JSON.stringify(['wireless', 'bluetooth', 'headphones', 'audio', 'noise-cancellation']),
        status: 'ACTIVE',
        isDigital: false,
        isFeatured: true,
        images: JSON.stringify(['/wireless-headphones.png', '/images/products/headphones-2.jpg']),
        thumbnail: '/wireless-headphones.png',
        vendorId: vendorUser.id,
        categoryId: accessoriesCategory.id,
      },
    }),
    prisma.product.create({
      data: {
        name: 'Smart Fitness Watch',
        slug: 'smart-fitness-watch',
        description: 'Advanced fitness tracking with heart rate monitoring, GPS, and 7-day battery life.',
        shortDescription: 'Smart watch with fitness tracking and GPS',
        sku: 'SFW-002',
        price: 299.99,
        comparePrice: 349.99,
        costPrice: 180.00,
        trackQuantity: true,
        quantity: 30,
        lowStockThreshold: 5,
        weight: 0.2,
        dimensions: JSON.stringify({ length: 4.5, width: 4.0, height: 1.2 }),
        metaTitle: 'Smart Fitness Watch - Health & Activity Tracker',
        metaDescription: 'Track your fitness goals with our advanced smart watch featuring GPS and heart rate monitoring.',
        tags: JSON.stringify(['smartwatch', 'fitness', 'gps', 'health', 'wearable']),
        status: 'ACTIVE',
        isDigital: false,
        isFeatured: true,
        images: JSON.stringify(['/smart-fitness-watch.png', '/images/products/watch-2.jpg']),
        thumbnail: '/smart-fitness-watch.png',
        vendorId: vendorUser.id,
        categoryId: accessoriesCategory.id,
      },
    }),
    prisma.product.create({
      data: {
        name: 'USB-C Fast Charger',
        slug: 'usb-c-fast-charger',
        description: '65W USB-C fast charger compatible with laptops, tablets, and smartphones.',
        shortDescription: '65W USB-C fast charger for all devices',
        sku: 'UFC-003',
        price: 49.99,
        comparePrice: 69.99,
        costPrice: 25.00,
        trackQuantity: true,
        quantity: 100,
        lowStockThreshold: 20,
        weight: 0.3,
        dimensions: JSON.stringify({ length: 10, width: 6, height: 3 }),
        metaTitle: 'USB-C Fast Charger 65W - Universal Compatibility',
        metaDescription: 'Fast charge all your devices with our 65W USB-C charger featuring universal compatibility.',
        tags: JSON.stringify(['usb-c', 'charger', 'fast-charging', '65w', 'universal']),
        status: 'ACTIVE',
        isDigital: false,
        isFeatured: false,
        images: JSON.stringify(['/usb-c-fast-charger.jpg', '/images/products/charger-2.jpg']),
        thumbnail: '/usb-c-fast-charger.jpg',
        vendorId: vendorUser.id,
        categoryId: accessoriesCategory.id,
      },
    }),
  ]);

  console.log('📱 Created products');

  // Create Shipping Methods
  const shippingMethods = await Promise.all([
    prisma.shippingMethod.create({
      data: {
        name: 'Standard Shipping',
        description: 'Standard delivery in 5-7 business days',
        carrier: 'FedEx',
        serviceCode: 'FEDEX_GROUND',
        baseRate: 9.99,
        rateType: 'FLAT_RATE',
        minDays: 5,
        maxDays: 7,
        maxWeight: 70.0,
        isActive: true,
      },
    }),
    prisma.shippingMethod.create({
      data: {
        name: 'Express Shipping',
        description: 'Fast delivery in 2-3 business days',
        carrier: 'FedEx',
        serviceCode: 'FEDEX_2_DAY',
        baseRate: 19.99,
        rateType: 'FLAT_RATE',
        minDays: 2,
        maxDays: 3,
        maxWeight: 70.0,
        isActive: true,
      },
    }),
    prisma.shippingMethod.create({
      data: {
        name: 'Overnight Shipping',
        description: 'Next business day delivery',
        carrier: 'FedEx',
        serviceCode: 'FEDEX_OVERNIGHT',
        baseRate: 39.99,
        rateType: 'FLAT_RATE',
        minDays: 1,
        maxDays: 1,
        maxWeight: 70.0,
        isActive: true,
      },
    }),
  ]);

  console.log('🚚 Created shipping methods');

  // Create Shipping Address
  const shippingAddress = await prisma.shippingAddress.create({
    data: {
      userId: customerUser.id,
      type: 'BOTH',
      firstName: 'Jane',
      lastName: 'Customer',
      company: '',
      address1: '123 Main Street',
      address2: 'Apt 4B',
      city: 'New York',
      state: 'NY',
      postalCode: '10001',
      country: 'US',
      phone: '+1-555-0003',
      isDefault: true,
    },
  });

  console.log('📍 Created shipping address');

  // Create Orders
  const order1 = await prisma.order.create({
    data: {
      orderNumber: 'ORD-2024-001',
      customerId: customerUser.id,
      status: 'DELIVERED',
      subtotal: 499.98,
      taxAmount: 40.00,
      shippingAmount: 9.99,
      discountAmount: 0.00,
      total: 549.97,
      shippingMethodId: shippingMethods[0].id,
      shippingAddressId: shippingAddress.id,
      billingAddressId: shippingAddress.id,
      trackingNumber: 'TRK123456789',
      estimatedDelivery: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      deliveredAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
      notes: 'Customer requested contactless delivery',
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    },
  });

  const order2 = await prisma.order.create({
    data: {
      orderNumber: 'ORD-2024-002',
      customerId: customerUser.id,
      status: 'SHIPPED',
      subtotal: 49.99,
      taxAmount: 4.00,
      shippingAmount: 19.99,
      discountAmount: 5.00,
      total: 68.98,
      shippingMethodId: shippingMethods[1].id,
      shippingAddressId: shippingAddress.id,
      billingAddressId: shippingAddress.id,
      trackingNumber: 'TRK987654321',
      estimatedDelivery: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    },
  });

  console.log('📦 Created orders');

  // Create Order Items
  await Promise.all([
    prisma.orderItem.create({
      data: {
        orderId: order1.id,
        productId: products[0].id,
        vendorId: vendorUser.id,
        quantity: 1,
        unitPrice: 199.99,
        total: 199.99,
        commissionRate: 0.15,
        commissionAmount: 30.00,
        vendorEarnings: 169.99,
      },
    }),
    prisma.orderItem.create({
      data: {
        orderId: order1.id,
        productId: products[1].id,
        vendorId: vendorUser.id,
        quantity: 1,
        unitPrice: 299.99,
        total: 299.99,
        commissionRate: 0.15,
        commissionAmount: 45.00,
        vendorEarnings: 254.99,
      },
    }),
    prisma.orderItem.create({
      data: {
        orderId: order2.id,
        productId: products[2].id,
        vendorId: vendorUser.id,
        quantity: 1,
        unitPrice: 49.99,
        total: 49.99,
        commissionRate: 0.15,
        commissionAmount: 7.50,
        vendorEarnings: 42.49,
      },
    }),
  ]);

  console.log('📋 Created order items');

  // Create Payments
  const payment1 = await prisma.payment.create({
    data: {
      orderId: order1.id,
      stripePaymentId: 'pi_test_123456',
      amount: 549.97,
      currency: 'USD',
      status: 'SUCCEEDED',
      method: 'CARD',
      stripeClientSecret: 'pi_test_123456_secret',
      stripeCustomerId: 'cus_test_customer',
      metadata: JSON.stringify({ card_brand: 'visa', last4: '4242' }),
    },
  });

  const payment2 = await prisma.payment.create({
    data: {
      orderId: order2.id,
      stripePaymentId: 'pi_test_789012',
      amount: 68.98,
      currency: 'USD',
      status: 'SUCCEEDED',
      method: 'CARD',
      stripeClientSecret: 'pi_test_789012_secret',
      stripeCustomerId: 'cus_test_customer',
      metadata: JSON.stringify({ card_brand: 'mastercard', last4: '5555' }),
    },
  });

  console.log('💳 Created payments');

  // Create Transactions
  await Promise.all([
    prisma.transaction.create({
      data: {
        paymentId: payment1.id,
        type: 'PAYMENT',
        amount: 549.97,
        currency: 'USD',
        status: 'COMPLETED',
        referenceId: 'pi_test_123456',
        description: 'Payment for order ORD-2024-001',
      },
    }),
    prisma.transaction.create({
      data: {
        paymentId: payment2.id,
        type: 'PAYMENT',
        amount: 68.98,
        currency: 'USD',
        status: 'COMPLETED',
        referenceId: 'pi_test_789012',
        description: 'Payment for order ORD-2024-002',
      },
    }),
  ]);

  console.log('💰 Created transactions');

  // Create Payout
  const payout = await prisma.payout.create({
    data: {
      vendorId: vendorUser.id,
      amount: 424.98,
      currency: 'USD',
      status: 'COMPLETED',
      method: 'BANK_TRANSFER',
      accountDetails: JSON.stringify({
        account_type: 'checking',
        routing_number: '110000000',
        account_number: '****1234',
        bank_name: 'Test Bank',
      }),
      stripePayoutId: 'po_test_123456',
      periodStart: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      periodEnd: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
      description: 'Monthly payout for vendor earnings',
    },
  });

  // Create Payout Transaction
  await prisma.transaction.create({
    data: {
      payoutId: payout.id,
      type: 'PAYOUT',
      amount: 424.98,
      currency: 'USD',
      status: 'COMPLETED',
      referenceId: 'po_test_123456',
      description: 'Vendor payout for period',
    },
  });

  console.log('💸 Created payout and transaction');

  // Create Shipments
  await Promise.all([
    prisma.shipment.create({
      data: {
        orderId: order1.id,
        shippingMethodId: shippingMethods[0].id,
        trackingNumber: 'TRK123456789',
        carrier: 'FedEx',
        status: 'DELIVERED',
        shippedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        estimatedDelivery: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        deliveredAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        weight: 1.0,
        dimensions: JSON.stringify({ length: 25, width: 20, height: 10 }),
        packageCount: 1,
        trackingEvents: JSON.stringify([
          { status: 'PICKED_UP', timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), location: 'Origin Facility' },
          { status: 'IN_TRANSIT', timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), location: 'Sorting Facility' },
          { status: 'DELIVERED', timestamp: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), location: 'Customer Address' },
        ]),
        shippingCost: 9.99,
        insuranceAmount: 10.00,
      },
    }),
    prisma.shipment.create({
      data: {
        orderId: order2.id,
        shippingMethodId: shippingMethods[1].id,
        trackingNumber: 'TRK987654321',
        carrier: 'FedEx',
        status: 'IN_TRANSIT',
        shippedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        estimatedDelivery: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        weight: 0.3,
        dimensions: JSON.stringify({ length: 12, width: 8, height: 4 }),
        packageCount: 1,
        trackingEvents: JSON.stringify([
          { status: 'PICKED_UP', timestamp: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), location: 'Origin Facility' },
          { status: 'IN_TRANSIT', timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000), location: 'Sorting Facility' },
        ]),
        shippingCost: 19.99,
        insuranceAmount: 5.00,
      },
    }),
  ]);

  console.log('🚛 Created shipments');

  // Create Product Reviews
  await Promise.all([
    prisma.productReview.create({
      data: {
        productId: products[0].id,
        userId: customerUser.id,
        rating: 5,
        title: 'Excellent sound quality!',
        comment: 'These headphones exceeded my expectations. The noise cancellation is fantastic and the battery life is as advertised.',
        isVerified: true,
      },
    }),
    prisma.productReview.create({
      data: {
        productId: products[1].id,
        userId: customerUser.id,
        rating: 4,
        title: 'Great fitness tracker',
        comment: 'Love the GPS accuracy and heart rate monitoring. Battery life could be better but overall very satisfied.',
        isVerified: true,
      },
    }),
  ]);

  console.log('⭐ Created product reviews');

  // Create Dispute
  const dispute = await prisma.dispute.create({
    data: {
      orderId: order2.id,
      customerId: customerUser.id,
      type: 'SHIPPING_ISSUE',
      status: 'OPEN',
      priority: 'MEDIUM',
      title: 'Package delayed beyond estimated delivery',
      description: 'My order was supposed to arrive yesterday but tracking shows it\'s still in transit. Need update on delivery timeline.',
    },
  });

  // Create Dispute Messages
  await Promise.all([
    prisma.disputeMessage.create({
      data: {
        disputeId: dispute.id,
        userId: customerUser.id,
        message: 'I ordered this item with express shipping for a specific event. The tracking hasn\'t updated in 24 hours.',
        attachments: "[]",
      },
    }),
    prisma.disputeMessage.create({
      data: {
        disputeId: dispute.id,
        userId: logisticsUser.id,
        message: 'We apologize for the delay. There was a weather-related issue at the sorting facility. Your package is now back in transit and should arrive within 24 hours.',
        attachments: "[]",
      },
    }),
  ]);

  console.log('🔧 Created dispute and messages');

  // Create Notifications
  await Promise.all([
    prisma.notification.create({
      data: {
        userId: customerUser.id,
        type: 'ORDER_UPDATE',
        channel: 'EMAIL',
        title: 'Order Delivered',
        message: 'Your order ORD-2024-001 has been delivered successfully.',
        data: JSON.stringify({ orderId: order1.id, trackingNumber: 'TRK123456789' }),
        status: 'DELIVERED',
        readAt: new Date(),
        sentAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
      },
    }),
    prisma.notification.create({
      data: {
        userId: vendorUser.id,
        type: 'PAYMENT_UPDATE',
        channel: 'IN_APP',
        title: 'Payout Processed',
        message: 'Your monthly payout of $424.98 has been processed and will arrive in 2-3 business days.',
        data: JSON.stringify({ payoutId: payout.id, amount: 424.98 }),
        status: 'SENT',
        sentAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    }),
    prisma.notification.create({
      data: {
        userId: adminUser.id,
        type: 'SYSTEM_ALERT',
        channel: 'IN_APP',
        title: 'New Dispute Created',
        message: 'A new dispute has been created for order ORD-2024-002. Priority: Medium',
        data: JSON.stringify({ disputeId: dispute.id, orderId: order2.id }),
        status: 'SENT',
        sentAt: new Date(Date.now() - 30 * 60 * 1000),
      },
    }),
  ]);

  console.log('🔔 Created notifications');

  // Create Analytics Events
  await Promise.all([
    prisma.analyticsEvent.create({
      data: {
        userId: customerUser.id,
        sessionId: 'sess_123456',
        event: 'page_view',
        properties: JSON.stringify({ page: '/products/wireless-bluetooth-headphones', referrer: 'google.com' }),
        page: '/products/wireless-bluetooth-headphones',
        referrer: 'https://google.com',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ipAddress: '192.168.1.100',
        createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    }),
    prisma.analyticsEvent.create({
      data: {
        userId: customerUser.id,
        sessionId: 'sess_123456',
        event: 'add_to_cart',
        properties: JSON.stringify({ productId: products[0].id, quantity: 1, price: 199.99 }),
        page: '/products/wireless-bluetooth-headphones',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ipAddress: '192.168.1.100',
        createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000 + 5 * 60 * 1000),
      },
    }),
    prisma.analyticsEvent.create({
      data: {
        userId: customerUser.id,
        sessionId: 'sess_123456',
        event: 'purchase',
        properties: JSON.stringify({ orderId: order1.id, total: 549.97, items: 2 }),
        page: '/checkout/success',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ipAddress: '192.168.1.100',
        createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000 + 15 * 60 * 1000),
      },
    }),
  ]);

  console.log('📊 Created analytics events');

  // Create Reports
  await prisma.report.create({
    data: {
      name: 'Monthly Sales Report',
      type: 'SALES',
      createdBy: adminUser.id,
      filters: JSON.stringify({ dateRange: 'last_30_days', status: 'delivered' }),
      dateRange: JSON.stringify({ start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), end: new Date() }),
      data: JSON.stringify({
        totalSales: 618.95,
        totalOrders: 2,
        averageOrderValue: 309.48,
        topProducts: [
          { name: 'Smart Fitness Watch', sales: 299.99, orders: 1 },
          { name: 'Wireless Bluetooth Headphones', sales: 199.99, orders: 1 },
        ],
      }),
      status: 'COMPLETED',
      fileUrl: '/reports/monthly-sales-2024-01.pdf',
      fileSize: 245760,
    },
  });

  console.log('📈 Created reports');

  console.log('✅ Database seeding completed successfully!');
  console.log('\n📋 Test Accounts Created:');
  console.log('👤 Admin: admin@platform.com / password123');
  console.log('🏪 Vendor: vendor@platform.com / password123');
  console.log('🛒 Customer: customer@platform.com / password123');
  console.log('🚚 Logistics: logistics@platform.com / password123');
  console.log('💰 Finance: finance@platform.com / password123');
  console.log('\n🎯 Sample Data Created:');
  console.log('📂 3 Categories (Electronics, Smartphones, Accessories)');
  console.log('📱 3 Products (Headphones, Smart Watch, USB Charger)');
  console.log('📦 2 Orders (1 Delivered, 1 Shipped)');
  console.log('💳 2 Payments (Both Successful)');
  console.log('🚛 2 Shipments (1 Delivered, 1 In Transit)');
  console.log('⭐ 2 Product Reviews');
  console.log('🔧 1 Active Dispute');
  console.log('🔔 3 Notifications');
  console.log('📊 3 Analytics Events');
  console.log('📈 1 Sales Report');
  console.log('💸 1 Vendor Payout');
}

main()
  .catch((e) => {
    console.error('❌ Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });