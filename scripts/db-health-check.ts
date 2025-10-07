#!/usr/bin/env ts-node

import { checkDatabaseHealth, getDatabaseStats, testDatabaseConnection, disconnectDatabase } from '../lib/db-utils';

/**
 * Standalone database health check script
 * Usage: npx ts-node scripts/db-health-check.ts
 */
async function main() {
  console.log('🔍 Starting database health check...\n');

  try {
    // Test basic connection
    console.log('1️⃣ Testing database connection...');
    const connectionTest = await testDatabaseConnection(3, 1000);
    
    if (!connectionTest) {
      console.error('❌ Database connection failed after 3 attempts');
      process.exit(1);
    }

    // Detailed health check
    console.log('\n2️⃣ Running detailed health check...');
    const healthCheck = await checkDatabaseHealth();
    
    console.log(`Status: ${healthCheck.status === 'healthy' ? '✅' : '❌'} ${healthCheck.status.toUpperCase()}`);
    console.log(`Message: ${healthCheck.message}`);
    console.log(`Response Time: ${healthCheck.responseTime}ms`);
    console.log(`Timestamp: ${healthCheck.timestamp.toISOString()}`);

    // Get database statistics
    console.log('\n3️⃣ Gathering database statistics...');
    const stats = await getDatabaseStats();
    
    console.log('\n📊 Database Statistics:');
    console.log(`Total Records: ${stats.totalRecords}`);
    console.log('\n📋 Table Counts:');
    
    Object.entries(stats.tables).forEach(([table, count]) => {
      console.log(`  ${table}: ${count}`);
    });
    
    console.log(`\nLast Updated: ${stats.lastUpdated.toISOString()}`);

    // Summary
    console.log('\n✅ Database health check completed successfully!');
    
    if (healthCheck.status === 'healthy' && stats.totalRecords > 0) {
      console.log('🎉 Database is healthy and contains data');
    } else if (healthCheck.status === 'healthy' && stats.totalRecords === 0) {
      console.log('⚠️  Database is healthy but empty - consider running seed script');
    }

  } catch (error) {
    console.error('❌ Health check failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exit(1);
  } finally {
    await disconnectDatabase();
  }
}

// Handle process termination gracefully
process.on('SIGINT', async () => {
  console.log('\n🛑 Health check interrupted');
  await disconnectDatabase();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Health check terminated');
  await disconnectDatabase();
  process.exit(0);
});

// Run the health check
main().catch((error) => {
  console.error('❌ Unexpected error:', error);
  process.exit(1);
});