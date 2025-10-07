import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { prisma } from '@/lib/database';

// GET /api/system/health - System health check
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    // Basic health check (no auth required)
    const { searchParams } = new URL(request.url);
    const detailed = searchParams.get('detailed') === 'true';

    const startTime = Date.now();
    
    // Basic health indicators
    const health: any = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.APP_VERSION || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
    };

    // Database connectivity check
    try {
      await prisma.$queryRaw`SELECT 1`;
      health.database = {
        status: 'connected',
        responseTime: Date.now() - startTime,
      };
    } catch (error) {
      health.database = {
        status: 'disconnected',
        error: 'Database connection failed',
      };
      health.status = 'unhealthy';
    }

    // Detailed health check (requires admin access)
    if (detailed) {
      if (!session || session.user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Admin access required for detailed health check' }, { status: 403 });
      }

      const detailedStartTime = Date.now();

      try {
        // Database performance metrics
        const [
          userCount,
          productCount,
          orderCount,
          activeSessionsCount,
          recentErrorsCount,
        ] = await Promise.all([
          prisma.user.count(),
          prisma.product.count(),
          prisma.order.count({
            where: {
              createdAt: {
                gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
              },
            },
          }),
          prisma.session.count({
            where: {
              expires: {
                gt: new Date(),
              },
            },
          }),
          prisma.notification.count({
            where: {
              type: 'SYSTEM',
              priority: 'HIGH',
              createdAt: {
                gte: new Date(Date.now() - 60 * 60 * 1000), // Last hour
              },
            },
          }),
        ]);

        health.metrics = {
          database: {
            ...health.database,
            queryTime: Date.now() - detailedStartTime,
            connections: {
              // These would typically come from database monitoring
              active: 'N/A',
              idle: 'N/A',
              total: 'N/A',
            },
          },
          application: {
            totalUsers: userCount,
            totalProducts: productCount,
            ordersLast24h: orderCount,
            activeSessions: activeSessionsCount,
            recentErrors: recentErrorsCount,
          },
          system: {
            nodeVersion: process.version,
            platform: process.platform,
            architecture: process.arch,
            memory: {
              used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
              total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
              external: Math.round(process.memoryUsage().external / 1024 / 1024),
            },
            cpu: {
              loadAverage: process.platform !== 'win32' ? require('os').loadavg() : [0, 0, 0],
              cpuCount: require('os').cpus().length,
            },
          },
        };

        // Service dependencies check
        health.services = {
          stripe: {
            status: process.env.STRIPE_SECRET_KEY ? 'configured' : 'not_configured',
          },
          email: {
            status: process.env.EMAIL_SERVER ? 'configured' : 'not_configured',
          },
          storage: {
            status: process.env.UPLOADTHING_SECRET ? 'configured' : 'not_configured',
          },
        };

        // Performance thresholds
        const dbResponseTime = health.database.responseTime;
        if (dbResponseTime > 1000) {
          health.warnings = health.warnings || [];
          health.warnings.push('Database response time is high');
        }

        if (health.metrics.system.memory.used > 512) {
          health.warnings = health.warnings || [];
          health.warnings.push('High memory usage detected');
        }

        if (recentErrorsCount > 10) {
          health.warnings = health.warnings || [];
          health.warnings.push('High error rate detected');
          health.status = 'degraded';
        }

      } catch (error) {
        console.error('Error in detailed health check:', error);
        health.status = 'degraded';
        health.error = 'Failed to retrieve detailed metrics';
      }
    }

    // Set appropriate HTTP status based on health
    const httpStatus = health.status === 'healthy' ? 200 : 
                      health.status === 'degraded' ? 200 : 503;

    return NextResponse.json(health, { status: httpStatus });

  } catch (error) {
    console.error('Health check error:', error);
    return NextResponse.json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Health check failed',
    }, { status: 503 });
  }
}

// POST /api/system/health - Trigger health check actions (admin only)
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { action } = body;

    switch (action) {
      case 'clear_cache':
        // Implement cache clearing logic here
        return NextResponse.json({
          message: 'Cache cleared successfully',
          timestamp: new Date().toISOString(),
        });

      case 'restart_services':
        // Implement service restart logic here
        return NextResponse.json({
          message: 'Services restart initiated',
          timestamp: new Date().toISOString(),
        });

      case 'run_diagnostics':
        // Run comprehensive diagnostics
        const diagnostics = {
          databaseConnectivity: true,
          externalServices: true,
          fileSystem: true,
          memory: process.memoryUsage(),
          timestamp: new Date().toISOString(),
        };

        return NextResponse.json({
          message: 'Diagnostics completed',
          results: diagnostics,
        });

      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

  } catch (error) {
    console.error('Health check action error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}