import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const settingQuerySchema = z.object({
  category: z.enum(['GENERAL', 'PAYMENT', 'EMAIL', 'SECURITY', 'FEATURES']).optional(),
  key: z.string().optional(),
});

const createSettingSchema = z.object({
  key: z.string().min(1).max(100),
  value: z.string().max(5000),
  category: z.enum(['GENERAL', 'PAYMENT', 'EMAIL', 'SECURITY', 'FEATURES']),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().default(false),
  dataType: z.enum(['STRING', 'NUMBER', 'BOOLEAN', 'JSON']).default('STRING'),
});

const updateSettingSchema = z.object({
  value: z.string().max(5000),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

// Helper function to parse setting value based on data type
function parseSettingValue(value: string, dataType: string) {
  switch (dataType) {
    case 'NUMBER':
      return parseFloat(value);
    case 'BOOLEAN':
      return value.toLowerCase() === 'true';
    case 'JSON':
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    default:
      return value;
  }
}

// GET /api/system/settings - Get system settings
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = settingQuerySchema.parse(Object.fromEntries(searchParams));

    // Build where clause
    const where: any = {};
    if (query.category) where.category = query.category;
    if (query.key) where.key = query.key;

    // Non-admin users can only see public settings
    if (session.user.role !== 'ADMIN') {
      where.isPublic = true;
    }

    const settings = await prisma.systemSetting.findMany({
      where,
      orderBy: [
        { category: 'asc' },
        { key: 'asc' },
      ],
    });

    // Parse values based on data type
    const parsedSettings = settings.map(setting => ({
      ...setting,
      parsedValue: parseSettingValue(setting.value, setting.dataType),
    }));

    // Group by category if no specific key requested
    if (!query.key) {
      const groupedSettings = parsedSettings.reduce((acc, setting) => {
        if (!acc[setting.category]) {
          acc[setting.category] = [];
        }
        acc[setting.category].push(setting);
        return acc;
      }, {} as Record<string, any[]>);

      return NextResponse.json({
        settings: groupedSettings,
        total: settings.length,
      });
    }

    return NextResponse.json({
      settings: parsedSettings,
      total: settings.length,
    });

  } catch (error) {
    console.error('Error fetching system settings:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/system/settings - Create new system setting
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const data = createSettingSchema.parse(body);

    // Check if setting key already exists
    const existingSetting = await prisma.systemSetting.findUnique({
      where: { key: data.key },
    });

    if (existingSetting) {
      return NextResponse.json({ error: 'Setting key already exists' }, { status: 409 });
    }

    // Validate value based on data type
    try {
      parseSettingValue(data.value, data.dataType);
    } catch (error) {
      return NextResponse.json({ error: 'Invalid value for specified data type' }, { status: 400 });
    }

    const setting = await prisma.systemSetting.create({
      data: {
        key: data.key,
        value: data.value,
        category: data.category,
        description: data.description,
        isPublic: data.isPublic,
        dataType: data.dataType,
        createdBy: session.user.id,
      },
    });

    return NextResponse.json({
      setting: {
        ...setting,
        parsedValue: parseSettingValue(setting.value, setting.dataType),
      },
      message: 'System setting created successfully',
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating system setting:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/system/settings - Bulk update system settings
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { settings } = z.object({
      settings: z.array(z.object({
        key: z.string(),
        value: z.string(),
      })),
    }).parse(body);

    const updatePromises = settings.map(async ({ key, value }) => {
      // Get existing setting to validate data type
      const existingSetting = await prisma.systemSetting.findUnique({
        where: { key },
      });

      if (!existingSetting) {
        throw new Error(`Setting with key '${key}' not found`);
      }

      // Validate value based on data type
      try {
        parseSettingValue(value, existingSetting.dataType);
      } catch (error) {
        throw new Error(`Invalid value for setting '${key}' with data type '${existingSetting.dataType}'`);
      }

      return prisma.systemSetting.update({
        where: { key },
        data: {
          value,
          updatedAt: new Date(),
        },
      });
    });

    const updatedSettings = await Promise.all(updatePromises);

    return NextResponse.json({
      message: `${updatedSettings.length} settings updated successfully`,
      updatedSettings: updatedSettings.map(setting => ({
        ...setting,
        parsedValue: parseSettingValue(setting.value, setting.dataType),
      })),
    });

  } catch (error) {
    console.error('Error updating system settings:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/system/settings - Delete system settings
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { keys } = z.object({
      keys: z.array(z.string()),
    }).parse(body);

    if (keys.length === 0) {
      return NextResponse.json({ error: 'No setting keys provided' }, { status: 400 });
    }

    const deletedSettings = await prisma.systemSetting.deleteMany({
      where: {
        key: { in: keys },
      },
    });

    return NextResponse.json({
      message: `${deletedSettings.count} settings deleted successfully`,
      deletedCount: deletedSettings.count,
    });

  } catch (error) {
    console.error('Error deleting system settings:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}