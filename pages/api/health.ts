import { NextApiRequest, NextApiResponse } from 'next';
import { HealthChecker, SystemMonitor, PerformanceMonitor } from '@/lib/monitoring';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Run health checks
    const healthStatus = await HealthChecker.runHealthChecks();
    
    // Get system metrics
    const systemMetrics = {
      memory: SystemMonitor.getMemoryUsage(),
      uptime: SystemMonitor.getUptime(),
      timestamp: new Date().toISOString()
    };
    
    // Get performance metrics
    const performanceMetrics = PerformanceMonitor.getMetrics();
    
    const response = {
      status: healthStatus.status,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV,
      checks: healthStatus.checks,
      system: systemMetrics,
      performance: performanceMetrics
    };
    
    // Return appropriate status code
    const statusCode = healthStatus.status === 'healthy' ? 200 : 503;
    
    res.status(statusCode).json(response);
  } catch (error) {
    console.error('Health check failed:', error);
    
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Health check failed'
    });
  }
}