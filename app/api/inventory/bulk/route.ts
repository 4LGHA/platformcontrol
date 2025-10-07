import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const bulkUpdateSchema = z.object({
  operations: z.array(z.object({
    productId: z.string().min(1, 'Product ID is required'),
    operation: z.enum(['SET', 'ADD', 'SUBTRACT']),
    quantity: z.number().int().min(0, 'Quantity must be non-negative'),
    reason: z.string().optional(),
  })).min(1, 'At least one operation is required').max(100, 'Maximum 100 operations per request'),
});

const bulkImportSchema = z.object({
  products: z.array(z.object({
    sku: z.string().min(1, 'SKU is required'),
    quantity: z.number().int().min(0, 'Quantity must be non-negative'),
    lowStockThreshold: z.number().int().min(0).optional(),
    location: z.string().optional(),
    reason: z.string().optional(),
  })).min(1, 'At least one product is required').max(500, 'Maximum 500 products per import'),
});

const exportQuerySchema = z.object({
  vendorId: z.string().optional(),
  categoryId: z.string().optional(),
  lowStock: z.boolean().optional(),
  outOfStock: z.boolean().optional(),
  format: z.enum(['json', 'csv']).default('json'),
});

// POST /api/inventory/bulk - Bulk inventory operations
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check permissions
    if (!['ADMIN', 'VENDOR', 'INVENTORY_MANAGER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const operation = searchParams.get('operation');

    if (operation === 'update') {
      return await handleBulkUpdate(request, session);
    } else if (operation === 'import') {
      return await handleBulkImport(request, session);
    } else {
      return NextResponse.json({ error: 'Invalid operation. Use ?operation=update or ?operation=import' }, { status: 400 });
    }

  } catch (error) {
    console.error('Error in bulk inventory operation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// GET /api/inventory/bulk - Export inventory data
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check permissions
    if (!['ADMIN', 'VENDOR', 'INVENTORY_MANAGER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = exportQuerySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    let whereClause: any = {};

    // Role-based filtering
    if (session.user.role === 'VENDOR') {
      whereClause.vendorId = session.user.id;
    } else if (query.vendorId) {
      whereClause.vendorId = query.vendorId;
    }

    if (query.categoryId) {
      whereClause.categoryId = query.categoryId;
    }

    if (query.lowStock) {
      whereClause.quantity = {
        lte: prisma.product.fields.lowStockThreshold,
      };
    }

    if (query.outOfStock) {
      whereClause.quantity = 0;
    }

    // Get inventory data
    const products = await prisma.product.findMany({
      where: whereClause,
      include: {
        category: {
          select: {
            id: true,
            name: true,
          }
        },
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
          }
        }
      },
      orderBy: { name: 'asc' },
    });

    const inventoryData = products.map(product => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      quantity: product.quantity,
      lowStockThreshold: product.lowStockThreshold,
      price: product.price,
      status: product.status,
      category: product.category?.name || 'Uncategorized',
      vendor: product.vendor?.name || 'Unknown',
      vendorEmail: product.vendor?.email || '',
      location: product.location,
      lastUpdated: product.updatedAt,
      isLowStock: product.quantity <= (product.lowStockThreshold || 0),
      isOutOfStock: product.quantity === 0,
    }));

    if (query.format === 'csv') {
      // Convert to CSV format
      const headers = [
        'ID', 'Name', 'SKU', 'Quantity', 'Low Stock Threshold', 'Price',
        'Status', 'Category', 'Vendor', 'Vendor Email', 'Location',
        'Last Updated', 'Is Low Stock', 'Is Out Of Stock'
      ];

      const csvRows = [
        headers.join(','),
        ...inventoryData.map(item => [
          item.id,
          `"${item.name}"`,
          item.sku,
          item.quantity,
          item.lowStockThreshold || 0,
          item.price,
          item.status,
          `"${item.category}"`,
          `"${item.vendor}"`,
          item.vendorEmail,
          `"${item.location || ''}"`,
          item.lastUpdated.toISOString(),
          item.isLowStock,
          item.isOutOfStock,
        ].join(','))
      ];

      const csvContent = csvRows.join('\n');

      return new NextResponse(csvContent, {
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="inventory-export-${new Date().toISOString().split('T')[0]}.csv"`,
        },
      });
    }

    return NextResponse.json({
      inventory: inventoryData,
      summary: {
        totalProducts: inventoryData.length,
        lowStockCount: inventoryData.filter(item => item.isLowStock).length,
        outOfStockCount: inventoryData.filter(item => item.isOutOfStock).length,
        totalValue: inventoryData.reduce((sum, item) => sum + (item.quantity * item.price), 0),
      },
      exportedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error exporting inventory:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Helper function for bulk update
async function handleBulkUpdate(request: NextRequest, session: any) {
  const body = await request.json();
  const data = bulkUpdateSchema.parse(body);

  const results = [];
  const errors = [];

  // Process operations in transaction
  await prisma.$transaction(async (tx) => {
    for (const operation of data.operations) {
      try {
        // Verify product exists and user has access
        const product = await tx.product.findUnique({
          where: { id: operation.productId },
          select: {
            id: true,
            name: true,
            sku: true,
            quantity: true,
            vendorId: true,
          }
        });

        if (!product) {
          errors.push({
            productId: operation.productId,
            error: 'Product not found',
          });
          continue;
        }

        // Check vendor access
        if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
          errors.push({
            productId: operation.productId,
            error: 'Access denied to this product',
          });
          continue;
        }

        // Calculate new quantity
        let newQuantity = product.quantity;
        switch (operation.operation) {
          case 'SET':
            newQuantity = operation.quantity;
            break;
          case 'ADD':
            newQuantity = product.quantity + operation.quantity;
            break;
          case 'SUBTRACT':
            newQuantity = Math.max(0, product.quantity - operation.quantity);
            break;
        }

        // Update product quantity
        const updatedProduct = await tx.product.update({
          where: { id: operation.productId },
          data: { quantity: newQuantity },
        });

        // Create stock movement record
        await tx.stockMovement.create({
          data: {
            productId: operation.productId,
            type: operation.operation === 'ADD' ? 'IN' : 'OUT',
            quantity: Math.abs(newQuantity - product.quantity),
            previousQuantity: product.quantity,
            newQuantity: newQuantity,
            reason: operation.reason || `Bulk ${operation.operation.toLowerCase()} operation`,
            userId: session.user.id,
          },
        });

        results.push({
          productId: operation.productId,
          productName: product.name,
          sku: product.sku,
          previousQuantity: product.quantity,
          newQuantity: newQuantity,
          operation: operation.operation,
          success: true,
        });

      } catch (error) {
        console.error(`Error processing operation for product ${operation.productId}:`, error);
        errors.push({
          productId: operation.productId,
          error: 'Failed to update product',
        });
      }
    }
  });

  return NextResponse.json({
    results,
    errors,
    summary: {
      total: data.operations.length,
      successful: results.length,
      failed: errors.length,
    },
  });
}

// Helper function for bulk import
async function handleBulkImport(request: NextRequest, session: any) {
  const body = await request.json();
  const data = bulkImportSchema.parse(body);

  const results = [];
  const errors = [];

  // Process imports in transaction
  await prisma.$transaction(async (tx) => {
    for (const item of data.products) {
      try {
        // Find product by SKU
        const product = await tx.product.findFirst({
          where: { sku: item.sku },
          select: {
            id: true,
            name: true,
            sku: true,
            quantity: true,
            vendorId: true,
          }
        });

        if (!product) {
          errors.push({
            sku: item.sku,
            error: 'Product not found',
          });
          continue;
        }

        // Check vendor access
        if (session.user.role === 'VENDOR' && product.vendorId !== session.user.id) {
          errors.push({
            sku: item.sku,
            error: 'Access denied to this product',
          });
          continue;
        }

        // Update product
        const updateData: any = {
          quantity: item.quantity,
        };

        if (item.lowStockThreshold !== undefined) {
          updateData.lowStockThreshold = item.lowStockThreshold;
        }

        if (item.location !== undefined) {
          updateData.location = item.location;
        }

        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: updateData,
        });

        // Create stock movement record
        if (item.quantity !== product.quantity) {
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              type: item.quantity > product.quantity ? 'IN' : 'OUT',
              quantity: Math.abs(item.quantity - product.quantity),
              previousQuantity: product.quantity,
              newQuantity: item.quantity,
              reason: item.reason || 'Bulk import',
              userId: session.user.id,
            },
          });
        }

        results.push({
          sku: item.sku,
          productName: product.name,
          previousQuantity: product.quantity,
          newQuantity: item.quantity,
          success: true,
        });

      } catch (error) {
        console.error(`Error processing import for SKU ${item.sku}:`, error);
        errors.push({
          sku: item.sku,
          error: 'Failed to import product',
        });
      }
    }
  });

  return NextResponse.json({
    results,
    errors,
    summary: {
      total: data.products.length,
      successful: results.length,
      failed: errors.length,
    },
  });
}