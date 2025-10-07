import { PrismaClient } from '@prisma/client';
import fs from 'fs/promises';
import path from 'path';

const prisma = new PrismaClient();

interface RestoreOptions {
  backupFile: string;
  clearExisting?: boolean;
  dryRun?: boolean;
  skipSystemData?: boolean;
}

interface RestoreResult {
  success: boolean;
  recordsRestored: number;
  tablesRestored: string[];
  timestamp: Date;
  error?: string;
  warnings?: string[];
}

/**
 * Restore database from a backup file
 */
async function restoreFromBackup(options: RestoreOptions): Promise<RestoreResult> {
  const {
    backupFile,
    clearExisting = true,
    dryRun = false,
    skipSystemData = false
  } = options;

  const timestamp = new Date();
  const warnings: string[] = [];
  let recordsRestored = 0;
  const tablesRestored: string[] = [];

  try {
    console.log('🔄 Starting database restore...');
    console.log(`📁 Backup file: ${backupFile}`);
    
    if (dryRun) {
      console.log('🧪 DRY RUN MODE - No changes will be made');
    }

    // Check if backup file exists
    try {
      await fs.access(backupFile);
    } catch {
      throw new Error(`Backup file not found: ${backupFile}`);
    }

    // Read and parse backup file
    const backupContent = await fs.readFile(backupFile, 'utf8');
    let backupData;
    
    try {
      backupData = JSON.parse(backupContent);
    } catch {
      throw new Error('Invalid JSON format in backup file');
    }

    // Validate backup format
    if (!backupData.data || !backupData.metadata) {
      throw new Error('Invalid backup file format - missing data or metadata');
    }

    console.log(`📊 Backup metadata:`);
    console.log(`  - Version: ${backupData.metadata.version}`);
    console.log(`  - Created: ${backupData.metadata.timestamp}`);
    console.log(`  - Generator: ${backupData.metadata.generator}`);

    if (clearExisting && !dryRun) {
      console.log('🗑️ Clearing existing data...');
      
      // Clear in reverse dependency order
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
      
      if (!skipSystemData && backupData.data.platformSettings) {
        await prisma.platformSetting.deleteMany();
      }
    }

    console.log('📥 Restoring data...');

    // Restore platform settings first (if not skipped)
    if (!skipSystemData && backupData.data.platformSettings?.length > 0) {
      if (!dryRun) {
        await prisma.platformSetting.createMany({ 
          data: backupData.data.platformSettings,
          skipDuplicates: true 
        });
      }
      recordsRestored += backupData.data.platformSettings.length;
      tablesRestored.push('platformSettings');
      console.log(`  ✅ Platform settings: ${backupData.data.platformSettings.length} records`);
    }

    // Restore users (without relations)
    if (backupData.data.users?.length > 0) {
      const usersData = backupData.data.users.map((user: any) => {
        const { profile, accounts, sessions, ...userData } = user;
        return userData;
      });
      
      if (!dryRun) {
        await prisma.user.createMany({ 
          data: usersData,
          skipDuplicates: true 
        });
      }
      recordsRestored += usersData.length;
      tablesRestored.push('users');
      console.log(`  ✅ Users: ${usersData.length} records`);
    }

    // Restore user profiles
    if (backupData.data.userProfiles?.length > 0) {
      if (!dryRun) {
        await prisma.userProfile.createMany({ 
          data: backupData.data.userProfiles,
          skipDuplicates: true 
        });
      }
      recordsRestored += backupData.data.userProfiles.length;
      tablesRestored.push('userProfiles');
      console.log(`  ✅ User profiles: ${backupData.data.userProfiles.length} records`);
    }

    // Restore categories
    if (backupData.data.categories?.length > 0) {
      if (!dryRun) {
        await prisma.category.createMany({ 
          data: backupData.data.categories,
          skipDuplicates: true 
        });
      }
      recordsRestored += backupData.data.categories.length;
      tablesRestored.push('categories');
      console.log(`  ✅ Categories: ${backupData.data.categories.length} records`);
    }

    // Restore products (without relations)
    if (backupData.data.products?.length > 0) {
      const productsData = backupData.data.products.map((product: any) => {
        const { category, reviews, ...productData } = product;
        return productData;
      });
      
      if (!dryRun) {
        await prisma.product.createMany({ 
          data: productsData,
          skipDuplicates: true 
        });
      }
      recordsRestored += productsData.length;
      tablesRestored.push('products');
      console.log(`  ✅ Products: ${productsData.length} records`);
    }

    // Restore shipping methods
    if (backupData.data.shippingMethods?.length > 0) {
      if (!dryRun) {
        await prisma.shippingMethod.createMany({ 
          data: backupData.data.shippingMethods,
          skipDuplicates: true 
        });
      }
      recordsRestored += backupData.data.shippingMethods.length;
      tablesRestored.push('shippingMethods');
      console.log(`  ✅ Shipping methods: ${backupData.data.shippingMethods.length} records`);
    }

    // Restore subscription plans
    if (backupData.data.subscriptionPlans?.length > 0) {
      if (!dryRun) {
        await prisma.subscriptionPlan.createMany({ 
          data: backupData.data.subscriptionPlans,
          skipDuplicates: true 
        });
      }
      recordsRestored += backupData.data.subscriptionPlans.length;
      tablesRestored.push('subscriptionPlans');
      console.log(`  ✅ Subscription plans: ${backupData.data.subscriptionPlans.length} records`);
    }

    // Restore orders (without relations)
    if (backupData.data.orders?.length > 0) {
      const ordersData = backupData.data.orders.map((order: any) => {
        const { items, payment, shipment, shippingAddress, ...orderData } = order;
        return orderData;
      });
      
      if (!dryRun) {
        await prisma.order.createMany({ 
          data: ordersData,
          skipDuplicates: true 
        });
      }
      recordsRestored += ordersData.length;
      tablesRestored.push('orders');
      console.log(`  ✅ Orders: ${ordersData.length} records`);
    }

    // Restore remaining entities...
    const remainingEntities = [
      'orderItems', 'payments', 'transactions', 'payouts', 
      'shipments', 'shippingAddresses', 'productReviews',
      'disputes', 'disputeMessages', 'subscriptions',
      'notifications', 'reports', 'analyticsEvents'
    ];

    for (const entity of remainingEntities) {
      if (backupData.data[entity]?.length > 0) {
        if (!dryRun) {
          const model = (prisma as any)[entity.replace(/s$/, '')];
          if (model) {
            await model.createMany({ 
              data: backupData.data[entity],
              skipDuplicates: true 
            });
          }
        }
        recordsRestored += backupData.data[entity].length;
        tablesRestored.push(entity);
        console.log(`  ✅ ${entity}: ${backupData.data[entity].length} records`);
      }
    }

    if (dryRun) {
      console.log('🧪 DRY RUN COMPLETED - No actual changes were made');
    } else {
      console.log('✅ Database restore completed successfully!');
    }
    
    console.log(`📊 Total records restored: ${recordsRestored}`);
    console.log(`📋 Tables restored: ${tablesRestored.length}`);

    return {
      success: true,
      recordsRestored,
      tablesRestored,
      timestamp,
      warnings: warnings.length > 0 ? warnings : undefined
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('❌ Restore failed:', errorMessage);
    
    return {
      success: false,
      recordsRestored: 0,
      tablesRestored: [],
      timestamp,
      error: errorMessage,
      warnings: warnings.length > 0 ? warnings : undefined
    };
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Validate backup file without restoring
 */
async function validateBackup(backupFile: string): Promise<{
  valid: boolean;
  metadata?: any;
  tableCount: number;
  recordCount: number;
  errors: string[];
}> {
  const errors: string[] = [];
  
  try {
    const backupContent = await fs.readFile(backupFile, 'utf8');
    const backupData = JSON.parse(backupContent);
    
    if (!backupData.metadata) {
      errors.push('Missing metadata section');
    }
    
    if (!backupData.data) {
      errors.push('Missing data section');
    }
    
    const tableCount = Object.keys(backupData.data || {}).length;
    const recordCount = Object.values(backupData.data || {}).reduce((total: number, table: any) => {
      return total + (Array.isArray(table) ? table.length : 0);
    }, 0);
    
    return {
      valid: errors.length === 0,
      metadata: backupData.metadata,
      tableCount,
      recordCount,
      errors
    };
    
  } catch (error) {
    errors.push(`Failed to read/parse backup file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    return {
      valid: false,
      tableCount: 0,
      recordCount: 0,
      errors
    };
  }
}

// CLI interface
async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  switch (command) {
    case 'restore':
      const backupFile = args[1];
      if (!backupFile) {
        console.error('❌ Please provide backup file path');
        console.log('Usage: npm run restore <backup-file> [--dry-run] [--keep-existing] [--skip-system]');
        process.exit(1);
      }
      
      const result = await restoreFromBackup({
        backupFile,
        clearExisting: !args.includes('--keep-existing'),
        dryRun: args.includes('--dry-run'),
        skipSystemData: args.includes('--skip-system')
      });
      
      process.exit(result.success ? 0 : 1);
      break;

    case 'validate':
      const validateFile = args[1];
      if (!validateFile) {
        console.error('❌ Please provide backup file path');
        process.exit(1);
      }
      
      const validation = await validateBackup(validateFile);
      console.log(`Backup validation: ${validation.valid ? '✅ Valid' : '❌ Invalid'}`);
      if (validation.metadata) {
        console.log(`Metadata:`, validation.metadata);
      }
      console.log(`Tables: ${validation.tableCount}, Records: ${validation.recordCount}`);
      if (validation.errors.length > 0) {
        console.log('Errors:', validation.errors);
      }
      break;

    default:
      console.log('Usage:');
      console.log('  npm run restore restore <file> [--dry-run] [--keep-existing] [--skip-system]');
      console.log('  npm run restore validate <file>');
      break;
  }
}

if (require.main === module) {
  main().catch(console.error);
}

export { restoreFromBackup, validateBackup };