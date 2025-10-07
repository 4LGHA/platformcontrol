import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const updateNotificationSchema = z.object({
  status: z.enum(['UNREAD', 'READ', 'ARCHIVED']).optional(),
  title: z.string().min(1).max(200).optional(),
  message: z.string().min(1).max(1000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  actionUrl: z.string().url().optional(),
  metadata: z.record(z.any()).optional(),
});

// GET /api/notifications/[id] - Get specific notification
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const notificationId = params.id;

    const notification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        OR: [
          { recipientId: session.user.id },
          { recipientRole: session.user.role },
          { recipientId: null, recipientRole: null }, // Broadcast notifications
        ],
      },
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
        creator: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!notification) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    // Parse metadata if it exists
    const notificationWithParsedMetadata = {
      ...notification,
      metadata: notification.metadata ? JSON.parse(notification.metadata) : null,
    };

    // Mark as read if it was unread
    if (notification.status === 'UNREAD') {
      await prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: 'READ',
          readAt: new Date(),
        },
      });
      notificationWithParsedMetadata.status = 'READ';
      notificationWithParsedMetadata.readAt = new Date();
    }

    return NextResponse.json({
      notification: notificationWithParsedMetadata,
    });

  } catch (error) {
    console.error('Error fetching notification:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/notifications/[id] - Update specific notification
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const notificationId = params.id;
    const body = await request.json();
    const data = updateNotificationSchema.parse(body);

    // Check if notification exists and user has access
    const existingNotification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        OR: [
          { recipientId: session.user.id },
          { recipientRole: session.user.role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });

    if (!existingNotification) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    // Only admin or creator can update notification content
    const canUpdateContent = session.user.role === 'ADMIN' || existingNotification.createdBy === session.user.id;
    
    if ((data.title || data.message || data.priority || data.actionUrl || data.metadata) && !canUpdateContent) {
      return NextResponse.json({ error: 'Access denied - can only update status' }, { status: 403 });
    }

    // Prepare update data
    const updateData: any = {
      updatedAt: new Date(),
    };

    if (data.status !== undefined) {
      updateData.status = data.status;
      if (data.status === 'READ' && existingNotification.status === 'UNREAD') {
        updateData.readAt = new Date();
      }
    }

    if (canUpdateContent) {
      if (data.title !== undefined) updateData.title = data.title;
      if (data.message !== undefined) updateData.message = data.message;
      if (data.priority !== undefined) updateData.priority = data.priority;
      if (data.actionUrl !== undefined) updateData.actionUrl = data.actionUrl;
      if (data.metadata !== undefined) {
        updateData.metadata = data.metadata ? JSON.stringify(data.metadata) : null;
      }
    }

    const updatedNotification = await prisma.notification.update({
      where: { id: notificationId },
      data: updateData,
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
        creator: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Parse metadata back to object
    const notificationWithParsedMetadata = {
      ...updatedNotification,
      metadata: updatedNotification.metadata ? JSON.parse(updatedNotification.metadata) : null,
    };

    return NextResponse.json({
      notification: notificationWithParsedMetadata,
      message: 'Notification updated successfully',
    });

  } catch (error) {
    console.error('Error updating notification:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/notifications/[id] - Delete specific notification
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const notificationId = params.id;

    // Check if notification exists and user has access
    const existingNotification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        OR: [
          { recipientId: session.user.id },
          { recipientRole: session.user.role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });

    if (!existingNotification) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    // Only admin or creator can delete notifications
    const canDelete = session.user.role === 'ADMIN' || existingNotification.createdBy === session.user.id;
    
    if (!canDelete) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    await prisma.notification.delete({
      where: { id: notificationId },
    });

    return NextResponse.json({
      message: 'Notification deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting notification:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}