import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const updateBackupSchema = z.object({
  description: z.string().max(500).optional(),
  metadata: z.record(z.any()).optional(),
});

// GET /api/system/backup/[id] - Get specific backup details
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const backup = await prisma.systemBackup.findUnique({
      where: { id: params.id },
      include: {
        createdBy: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
        restores: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            initiatedBy: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!backup) {
      return NextResponse.json({ error: 'Backup not found' }, { status: 404 });
    }

    // Calculate backup age and size formatting
    const ageInHours = Math.floor((Date.now() - backup.createdAt.getTime()) / (1000 * 60 * 60));
    const formattedSize = backup.size ? formatBytes(backup.size) : 'Unknown';

    return NextResponse.json({
      backup: {
        ...backup,
        ageInHours,
        formattedSize,
      },
    });

  } catch (error) {
    console.error('Error fetching backup:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/system/backup/[id] - Update backup metadata
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const data = updateBackupSchema.parse(body);

    // Check if backup exists
    const existingBackup = await prisma.systemBackup.findUnique({
      where: { id: params.id },
    });

    if (!existingBackup) {
      return NextResponse.json({ error: 'Backup not found' }, { status: 404 });
    }

    // Update backup
    const updatedBackup = await prisma.systemBackup.update({
      where: { id: params.id },
      data: {
        description: data.description !== undefined ? data.description : existingBackup.description,
        metadata: data.metadata !== undefined ? {
          ...existingBackup.metadata,
          ...data.metadata,
        } : existingBackup.metadata,
        updatedAt: new Date(),
      },
      include: {
        createdBy: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    return NextResponse.json({
      backup: updatedBackup,
      message: 'Backup updated successfully',
    });

  } catch (error) {
    console.error('Error updating backup:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/system/backup/[id] - Delete backup
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === 'true';

    // Check if backup exists
    const backup = await prisma.systemBackup.findUnique({
      where: { id: params.id },
      include: {
        restores: true,
      },
    });

    if (!backup) {
      return NextResponse.json({ error: 'Backup not found' }, { status: 404 });
    }

    // Check if backup is currently being used
    if (backup.status === 'IN_PROGRESS' && !force) {
      return NextResponse.json({ 
        error: 'Cannot delete backup in progress. Use force=true to override.' 
      }, { status: 400 });
    }

    // Check if there are recent restores from this backup
    const recentRestores = backup.restores.filter(
      restore => restore.createdAt > new Date(Date.now() - 24 * 60 * 60 * 1000)
    );

    if (recentRestores.length > 0 && !force) {
      return NextResponse.json({ 
        error: 'Backup has recent restore operations. Use force=true to override.',
        recentRestores: recentRestores.length,
      }, { status: 400 });
    }

    // Delete associated restores first
    await prisma.systemRestore.deleteMany({
      where: { backupId: params.id },
    });

    // Delete the backup
    await prisma.systemBackup.delete({
      where: { id: params.id },
    });

    // In production, also delete the actual backup file from storage
    // await deleteBackupFile(backup.filename);

    return NextResponse.json({
      message: 'Backup deleted successfully',
      deletedRestores: backup.restores.length,
    });

  } catch (error) {
    console.error('Error deleting backup:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Utility function to format bytes
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}