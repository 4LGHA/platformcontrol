import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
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

// GET /api/system/settings/[key] - Get specific system setting
export async function GET(
  request: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const settingKey = decodeURIComponent(params.key);

    const where: any = { key: settingKey };
    
    // Non-admin users can only see public settings
    if (session.user.role !== 'ADMIN') {
      where.isPublic = true;
    }

    const setting = await prisma.systemSetting.findFirst({
      where,
    });

    if (!setting) {
      return NextResponse.json({ error: 'Setting not found or access denied' }, { status: 404 });
    }

    return NextResponse.json({
      setting: {
        ...setting,
        parsedValue: parseSettingValue(setting.value, setting.dataType),
      },
    });

  } catch (error) {
    console.error('Error fetching system setting:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/system/settings/[key] - Update specific system setting
export async function PUT(
  request: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const settingKey = decodeURIComponent(params.key);
    const body = await request.json();
    const data = updateSettingSchema.parse(body);

    // Check if setting exists
    const existingSetting = await prisma.systemSetting.findUnique({
      where: { key: settingKey },
    });

    if (!existingSetting) {
      return NextResponse.json({ error: 'Setting not found' }, { status: 404 });
    }

    // Validate value based on data type
    try {
      parseSettingValue(data.value, existingSetting.dataType);
    } catch (error) {
      return NextResponse.json({ 
        error: `Invalid value for data type '${existingSetting.dataType}'` 
      }, { status: 400 });
    }

    const updatedSetting = await prisma.systemSetting.update({
      where: { key: settingKey },
      data: {
        value: data.value,
        description: data.description !== undefined ? data.description : existingSetting.description,
        isPublic: data.isPublic !== undefined ? data.isPublic : existingSetting.isPublic,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      setting: {
        ...updatedSetting,
        parsedValue: parseSettingValue(updatedSetting.value, updatedSetting.dataType),
      },
      message: 'System setting updated successfully',
    });

  } catch (error) {
    console.error('Error updating system setting:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/system/settings/[key] - Delete specific system setting
export async function DELETE(
  request: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const settingKey = decodeURIComponent(params.key);

    // Check if setting exists
    const existingSetting = await prisma.systemSetting.findUnique({
      where: { key: settingKey },
    });

    if (!existingSetting) {
      return NextResponse.json({ error: 'Setting not found' }, { status: 404 });
    }

    await prisma.systemSetting.delete({
      where: { key: settingKey },
    });

    return NextResponse.json({
      message: 'System setting deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting system setting:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}