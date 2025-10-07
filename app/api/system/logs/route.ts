import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';
import { z } from 'zod';

// Validation schemas
const logsQuerySchema = z.object({
  level: z.enum(['ERROR', 'WARN', 'INFO', 'DEBUG']).optional(),
  service: z.string().optional(),
  userId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  search: z.string().optional(),
  page: z.string().optional().transform(val => val ? parseInt(val) : 1),
  limit: z.string().optional().transform(val => val ? parseInt(val) : 50),
});

const createLogSchema = z.object({
  level: z.enum(['ERROR', 'WARN', 'INFO', 'DEBUG']),
  message: z.string().min(1).max(2000),
  service: z.string().min(1).max(100),
  userId: z.string().optional(),
  metadata: z.record(z.any()).optional(),
  stackTrace: z.string().optional(),
});

// GET /api/system/logs - Retrieve system logs
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = logsQuerySchema.parse(Object.fromEntries(searchParams));

    const where: any = {};

    // Apply filters
    if (query.level) {
      where.level = query.level;
    }

    if (query.service) {
      where.service = query.service;
    }

    if (query.userId) {
      where.userId = query.userId;
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    if (query.search) {
      where.OR = [
        { message: { contains: query.search, mode: 'insensitive' } },
        { service: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;

    const [logs, totalCount] = await Promise.all([
      prisma.systemLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
            },
          },
        },
      }),
      prisma.systemLog.count({ where }),
    ]);

    // Get log statistics
    const stats = await prisma.systemLog.groupBy({
      by: ['level'],
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
        },
      },
      _count: {
        id: true,
      },
    });

    const logStats = stats.reduce((acc, stat) => {
      acc[stat.level] = stat._count.id;
      return acc;
    }, {} as Record<string, number>);

    return NextResponse.json({
      logs,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: totalCount,
        pages: Math.ceil(totalCount / query.limit),
      },
      stats: logStats,
    });

  } catch (error) {
    console.error('Error fetching system logs:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid query parameters', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/system/logs - Create system log entry
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !['ADMIN', 'SYSTEM'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Admin or system access required' }, { status: 403 });
    }

    const body = await request.json();
    const data = createLogSchema.parse(body);

    const log = await prisma.systemLog.create({
      data: {
        level: data.level,
        message: data.message,
        service: data.service,
        userId: data.userId,
        metadata: data.metadata || {},
        stackTrace: data.stackTrace,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
          },
        },
      },
    });

    return NextResponse.json({
      log,
      message: 'Log entry created successfully',
    }, { status: 201 });

  } catch (error) {
    console.error('Error creating system log:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/system/logs - Bulk delete system logs
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const olderThan = searchParams.get('olderThan');
    const level = searchParams.get('level');
    const service = searchParams.get('service');

    const where: any = {};

    if (olderThan) {
      where.createdAt = {
        lt: new Date(olderThan),
      };
    }

    if (level) {
      where.level = level;
    }

    if (service) {
      where.service = service;
    }

    const deletedCount = await prisma.systemLog.deleteMany({
      where,
    });

    return NextResponse.json({
      message: `${deletedCount.count} log entries deleted successfully`,
      deletedCount: deletedCount.count,
    });

  } catch (error) {
    console.error('Error deleting system logs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}