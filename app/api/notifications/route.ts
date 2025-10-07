import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const notificationQuerySchema = z.object({
  type: z.enum(['ORDER', 'PAYMENT', 'INVENTORY', 'SYSTEM', 'PROMOTION']).optional(),
  status: z.enum(['UNREAD', 'READ', 'ARCHIVED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const createNotificationSchema = z.object({
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(1000),
  type: z.enum(['ORDER', 'PAYMENT', 'INVENTORY', 'SYSTEM', 'PROMOTION']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  recipientId: z.string().optional(),
  recipientRole: z.enum(['ADMIN', 'VENDOR', 'CUSTOMER', 'LOGISTICS', 'FINANCE']).optional(),
  actionUrl: z.string().url().optional(),
  metadata: z.record(z.any()).optional(),
  scheduledFor: z.string().datetime().optional(),
});

const updateNotificationSchema = z.object({
  status: z.enum(['UNREAD', 'READ', 'ARCHIVED']).optional(),
  readAt: z.string().datetime().optional(),
});

// GET /api/notifications - Get notifications for user
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = notificationQuerySchema.parse(Object.fromEntries(searchParams));

    const skip = (query.page - 1) * query.limit;

    // Build where clause
    const where: any = {
      OR: [
        { recipientId: session.user.id },
        { recipientRole: session.user.role },
        { recipientId: null, recipientRole: null }, // Broadcast notifications
      ],
    };

    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) where.createdAt.lte = new Date(query.endDate);
    }

    const [notifications, totalCount, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [
          { priority: 'desc' },
          { createdAt: 'desc' },
        ],
        include: {
          recipient: {
            select: { id: true, name: true, email: true },
          },
        },
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: {
          ...where,
          status: 'UNREAD',
        },
      }),
    ]);

    return NextResponse.json({
      notifications,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: totalCount,
        pages: Math.ceil(totalCount / query.limit),
      },
      summary: {
        unreadCount,
        totalCount,
      },
    });

  } catch (error) {
    console.error('Error fetching notifications:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/notifications - Create new notification
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only admin and system can create notifications
    if (!['ADMIN', 'SYSTEM'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const data = createNotificationSchema.parse(body);

    // Validate recipient if specified
    if (data.recipientId) {
      const recipient = await prisma.user.findUnique({
        where: { id: data.recipientId },
      });
      if (!recipient) {
        return NextResponse.json({ error: 'Recipient not found' }, { status: 404 });
      }
    }

    const notification = await prisma.notification.create({
      data: {
        title: data.title,
        message: data.message,
        type: data.type,
        priority: data.priority,
        recipientId: data.recipientId,
        recipientRole: data.recipientRole,
        actionUrl: data.actionUrl,
        metadata: data.metadata ? JSON.stringify(data.metadata) : null,
        scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : null,
        createdBy: session.user.id,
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

    // Parse metadata back to object
    const notificationWithParsedMetadata = {
      ...notification,
      metadata: notification.metadata ? JSON.parse(notification.metadata) : null,
    };

    return NextResponse.json({
      notification: notificationWithParsedMetadata,
      message: 'Notification created successfully',
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating notification:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PUT /api/notifications - Bulk update notifications
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { notificationIds, ...updateData } = z.object({
      notificationIds: z.array(z.string()),
      status: z.enum(['UNREAD', 'READ', 'ARCHIVED']).optional(),
    }).parse(body);

    if (notificationIds.length === 0) {
      return NextResponse.json({ error: 'No notification IDs provided' }, { status: 400 });
    }

    // Verify user can update these notifications
    const notifications = await prisma.notification.findMany({
      where: {
        id: { in: notificationIds },
        OR: [
          { recipientId: session.user.id },
          { recipientRole: session.user.role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });

    if (notifications.length !== notificationIds.length) {
      return NextResponse.json({ error: 'Some notifications not found or access denied' }, { status: 403 });
    }

    const updatedNotifications = await prisma.notification.updateMany({
      where: {
        id: { in: notificationIds },
      },
      data: {
        ...updateData,
        ...(updateData.status === 'READ' && { readAt: new Date() }),
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      message: `${updatedNotifications.count} notifications updated successfully`,
      updatedCount: updatedNotifications.count,
    });

  } catch (error) {
    console.error('Error updating notifications:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/notifications - Bulk delete notifications
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { notificationIds } = z.object({
      notificationIds: z.array(z.string()),
    }).parse(body);

    if (notificationIds.length === 0) {
      return NextResponse.json({ error: 'No notification IDs provided' }, { status: 400 });
    }

    // Verify user can delete these notifications
    const notifications = await prisma.notification.findMany({
      where: {
        id: { in: notificationIds },
        OR: [
          { recipientId: session.user.id },
          { recipientRole: session.user.role },
          { recipientId: null, recipientRole: null },
        ],
      },
    });

    if (notifications.length !== notificationIds.length) {
      return NextResponse.json({ error: 'Some notifications not found or access denied' }, { status: 403 });
    }

    const deletedNotifications = await prisma.notification.deleteMany({
      where: {
        id: { in: notificationIds },
      },
    });

    return NextResponse.json({
      message: `${deletedNotifications.count} notifications deleted successfully`,
      deletedCount: deletedNotifications.count,
    });

  } catch (error) {
    console.error('Error deleting notifications:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}