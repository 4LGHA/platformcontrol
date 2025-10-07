import { PrismaClient } from '@prisma/client';

// Global Prisma instance for connection pooling
declare global {
  var __prisma: PrismaClient | undefined;
}

// Create a singleton Prisma client
export const prisma = globalThis.__prisma || new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

if (process.env.NODE_ENV !== 'production') {
  globalThis.__prisma = prisma;
}

/**
 * Database health check utility
 * Tests the database connection and returns status information
 */
export async function checkDatabaseHealth(): Promise<{
  status: 'healthy' | 'unhealthy';
  message: string;
  timestamp: Date;
  responseTime?: number;
}> {
  const startTime = Date.now();
  
  try {
    // Simple query to test connection
    await prisma.$queryRaw`SELECT 1`;
    
    const responseTime = Date.now() - startTime;
    
    return {
      status: 'healthy',
      message: 'Database connection is working properly',
      timestamp: new Date(),
      responseTime,
    };
  } catch (error) {
    return {
      status: 'unhealthy',
      message: `Database connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      timestamp: new Date(),
    };
  }
}

/**
 * Get database statistics
 * Returns useful information about the database state
 */
export async function getDatabaseStats(): Promise<{
  tables: Record<string, number>;
  totalRecords: number;
  lastUpdated: Date;
}> {
  try {
    const [
      userCount,
      productCount,
      orderCount,
      paymentCount,
      disputeCount,
      notificationCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.product.count(),
      prisma.order.count(),
      prisma.payment.count(),
      prisma.dispute.count(),
      prisma.notification.count(),
    ]);

    const tables = {
      users: userCount,
      products: productCount,
      orders: orderCount,
      payments: paymentCount,
      disputes: disputeCount,
      notifications: notificationCount,
    };

    const totalRecords = Object.values(tables).reduce((sum, count) => sum + count, 0);

    return {
      tables,
      totalRecords,
      lastUpdated: new Date(),
    };
  } catch (error) {
    throw new Error(`Failed to get database stats: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Test database connection with retry logic
 * Useful for startup health checks
 */
export async function testDatabaseConnection(maxRetries: number = 3, retryDelay: number = 1000): Promise<boolean> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      console.log(`✅ Database connection successful on attempt ${attempt}`);
      return true;
    } catch (error) {
      console.log(`❌ Database connection failed on attempt ${attempt}:`, error instanceof Error ? error.message : 'Unknown error');
      
      if (attempt === maxRetries) {
        return false;
      }
      
      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, retryDelay));
    }
  }
  
  return false;
}

/**
 * Gracefully disconnect from the database
 * Should be called when the application shuts down
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    console.log('✅ Database disconnected successfully');
  } catch (error) {
    console.error('❌ Error disconnecting from database:', error);
  }
}

/**
 * Reset database to initial state (development only)
 * WARNING: This will delete all data!
 */
export async function resetDatabase(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Database reset is not allowed in production environment');
  }

  try {
    // Clear all data in reverse order of dependencies
    await prisma.analyticsEvent.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.report.deleteMany();
    await prisma.disputeMessage.deleteMany();
    await prisma.dispute.deleteMany();
    await prisma.subscription.deleteMany();
    await prisma.subscriptionPlan.deleteMany();
    await prisma.shipment.deleteMany();
    await prisma.shippingAddress.deleteMany();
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

    console.log('✅ Database reset completed successfully');
  } catch (error) {
    throw new Error(`Failed to reset database: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Backup database data to JSON (development utility)
 * Returns serialized data for all major tables
 */
export async function backupDatabaseData(): Promise<{
  users: any[];
  products: any[];
  orders: any[];
  payments: any[];
  timestamp: Date;
}> {
  try {
    const [users, products, orders, payments] = await Promise.all([
      prisma.user.findMany({ include: { profile: true } }),
      prisma.product.findMany({ include: { category: true, reviews: true } }),
      prisma.order.findMany({ include: { items: true, payment: true, shipment: true } }),
      prisma.payment.findMany({ include: { order: true } }),
    ]);

    return {
      users,
      products,
      orders,
      payments,
      timestamp: new Date(),
    };
  } catch (error) {
    throw new Error(`Failed to backup database: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Export the prisma client as default
export default prisma;