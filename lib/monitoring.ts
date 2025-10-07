import { NextRequest } from 'next/server';
import * as Sentry from '@sentry/nextjs';

// Performance monitoring
export class PerformanceMonitor {
  private static metrics = new Map<string, number[]>();
  
  static startTimer(label: string): () => number {
    const start = performance.now();
    
    return () => {
      const duration = performance.now() - start;
      this.recordMetric(label, duration);
      return duration;
    };
  }
  
  static recordMetric(label: string, value: number): void {
    if (!this.metrics.has(label)) {
      this.metrics.set(label, []);
    }
    
    const values = this.metrics.get(label)!;
    values.push(value);
    
    // Keep only last 100 measurements
    if (values.length > 100) {
      values.shift();
    }
  }
  
  static getMetrics(): Record<string, { avg: number; min: number; max: number; count: number }> {
    const result: Record<string, any> = {};
    
    for (const [label, values] of this.metrics.entries()) {
      if (values.length > 0) {
        result[label] = {
          avg: values.reduce((a, b) => a + b, 0) / values.length,
          min: Math.min(...values),
          max: Math.max(...values),
          count: values.length
        };
      }
    }
    
    return result;
  }
  
  static clearMetrics(): void {
    this.metrics.clear();
  }
}

// Application logger
export class Logger {
  private static context: string = 'App';
  
  static setContext(context: string): void {
    this.context = context;
  }
  
  static info(message: string, meta?: any): void {
    const logEntry = {
      level: 'info',
      message,
      context: this.context,
      timestamp: new Date().toISOString(),
      meta
    };
    
    console.log(JSON.stringify(logEntry));
    
    // Send to external logging service in production
    if (process.env.NODE_ENV === 'production') {
      this.sendToLoggingService(logEntry);
    }
  }
  
  static warn(message: string, meta?: any): void {
    const logEntry = {
      level: 'warn',
      message,
      context: this.context,
      timestamp: new Date().toISOString(),
      meta
    };
    
    console.warn(JSON.stringify(logEntry));
    
    if (process.env.NODE_ENV === 'production') {
      this.sendToLoggingService(logEntry);
    }
  }
  
  static error(message: string, error?: Error, meta?: any): void {
    const logEntry = {
      level: 'error',
      message,
      context: this.context,
      timestamp: new Date().toISOString(),
      error: error ? {
        name: error.name,
        message: error.message,
        stack: error.stack
      } : undefined,
      meta
    };
    
    console.error(JSON.stringify(logEntry));
    
    // Send to Sentry
    if (error) {
      Sentry.captureException(error, {
        contexts: {
          custom: {
            context: this.context,
            meta
          }
        }
      });
    }
    
    if (process.env.NODE_ENV === 'production') {
      this.sendToLoggingService(logEntry);
    }
  }
  
  static debug(message: string, meta?: any): void {
    if (process.env.NODE_ENV === 'development') {
      const logEntry = {
        level: 'debug',
        message,
        context: this.context,
        timestamp: new Date().toISOString(),
        meta
      };
      
      console.debug(JSON.stringify(logEntry));
    }
  }
  
  private static sendToLoggingService(logEntry: any): void {
    // Implementation for external logging service (e.g., CloudWatch, Datadog)
    // This would typically be an HTTP request to your logging endpoint
  }
}

// Health check utilities
export class HealthChecker {
  private static checks = new Map<string, () => Promise<boolean>>();
  
  static registerCheck(name: string, check: () => Promise<boolean>): void {
    this.checks.set(name, check);
  }
  
  static async runHealthChecks(): Promise<{
    status: 'healthy' | 'unhealthy';
    checks: Record<string, { status: 'pass' | 'fail'; duration: number; error?: string }>;
  }> {
    const results: Record<string, any> = {};
    let overallHealthy = true;
    
    for (const [name, check] of this.checks.entries()) {
      const timer = PerformanceMonitor.startTimer(`health_check_${name}`);
      
      try {
        const result = await Promise.race([
          check(),
          new Promise<boolean>((_, reject) => 
            setTimeout(() => reject(new Error('Health check timeout')), 5000)
          )
        ]);
        
        results[name] = {
          status: result ? 'pass' : 'fail',
          duration: timer()
        };
        
        if (!result) {
          overallHealthy = false;
        }
      } catch (error) {
        results[name] = {
          status: 'fail',
          duration: timer(),
          error: error instanceof Error ? error.message : 'Unknown error'
        };
        overallHealthy = false;
      }
    }
    
    return {
      status: overallHealthy ? 'healthy' : 'unhealthy',
      checks: results
    };
  }
}

// Request tracking middleware
export class RequestTracker {
  static track(req: NextRequest) {
    const requestId = crypto.randomUUID();
    const startTime = Date.now();
    
    // Add request ID to headers for tracing
    req.headers.set('x-request-id', requestId);
    
    Logger.info('Request started', {
      requestId,
      method: req.method,
      url: req.url,
      userAgent: req.headers.get('user-agent'),
      ip: this.getClientIP(req)
    });
    
    return {
      requestId,
      finish: (statusCode: number, error?: Error) => {
        const duration = Date.now() - startTime;
        
        PerformanceMonitor.recordMetric('request_duration', duration);
        PerformanceMonitor.recordMetric(`request_duration_${req.method}`, duration);
        
        if (error) {
          Logger.error('Request failed', error, {
            requestId,
            method: req.method,
            url: req.url,
            statusCode,
            duration
          });
        } else {
          Logger.info('Request completed', {
            requestId,
            method: req.method,
            url: req.url,
            statusCode,
            duration
          });
        }
      }
    };
  }
  
  private static getClientIP(req: NextRequest): string {
    const forwarded = req.headers.get('x-forwarded-for');
    const realIP = req.headers.get('x-real-ip');
    
    if (forwarded) {
      return forwarded.split(',')[0].trim();
    }
    
    if (realIP) {
      return realIP;
    }
    
    return req.ip || 'unknown';
  }
}

// Error tracking and reporting
export class ErrorTracker {
  static captureException(error: Error, context?: any): void {
    Logger.error('Exception captured', error, context);
    
    Sentry.captureException(error, {
      contexts: {
        custom: context
      }
    });
  }
  
  static captureMessage(message: string, level: 'info' | 'warning' | 'error' = 'info', context?: any): void {
    Logger.info(message, context);
    
    Sentry.captureMessage(message, level as any);
  }
  
  static setUser(user: { id: string; email?: string; role?: string }): void {
    Sentry.setUser(user);
  }
  
  static setTag(key: string, value: string): void {
    Sentry.setTag(key, value);
  }
  
  static addBreadcrumb(message: string, category?: string, data?: any): void {
    Sentry.addBreadcrumb({
      message,
      category,
      data,
      timestamp: Date.now() / 1000
    });
  }
}

// Business metrics tracking
export class BusinessMetrics {
  private static metrics = new Map<string, number>();
  
  static increment(metric: string, value: number = 1): void {
    const current = this.metrics.get(metric) || 0;
    this.metrics.set(metric, current + value);
    
    Logger.info('Business metric incremented', {
      metric,
      value,
      total: current + value
    });
  }
  
  static gauge(metric: string, value: number): void {
    this.metrics.set(metric, value);
    
    Logger.info('Business metric set', {
      metric,
      value
    });
  }
  
  static getMetrics(): Record<string, number> {
    return Object.fromEntries(this.metrics.entries());
  }
  
  static clearMetrics(): void {
    this.metrics.clear();
  }
}

// Database monitoring
export class DatabaseMonitor {
  static async trackQuery<T>(
    queryName: string,
    query: () => Promise<T>
  ): Promise<T> {
    const timer = PerformanceMonitor.startTimer(`db_query_${queryName}`);
    
    try {
      const result = await query();
      const duration = timer();
      
      Logger.debug('Database query completed', {
        queryName,
        duration
      });
      
      return result;
    } catch (error) {
      timer();
      
      Logger.error('Database query failed', error as Error, {
        queryName
      });
      
      throw error;
    }
  }
  
  static recordConnectionPoolStats(stats: {
    total: number;
    idle: number;
    active: number;
    waiting: number;
  }): void {
    PerformanceMonitor.recordMetric('db_pool_total', stats.total);
    PerformanceMonitor.recordMetric('db_pool_idle', stats.idle);
    PerformanceMonitor.recordMetric('db_pool_active', stats.active);
    PerformanceMonitor.recordMetric('db_pool_waiting', stats.waiting);
  }
}

// System resource monitoring
export class SystemMonitor {
  static getMemoryUsage(): NodeJS.MemoryUsage {
    return process.memoryUsage();
  }
  
  static getCPUUsage(): NodeJS.CpuUsage {
    return process.cpuUsage();
  }
  
  static getUptime(): number {
    return process.uptime();
  }
  
  static recordSystemMetrics(): void {
    const memory = this.getMemoryUsage();
    const cpu = this.getCPUUsage();
    
    PerformanceMonitor.recordMetric('memory_rss', memory.rss);
    PerformanceMonitor.recordMetric('memory_heap_used', memory.heapUsed);
    PerformanceMonitor.recordMetric('memory_heap_total', memory.heapTotal);
    PerformanceMonitor.recordMetric('cpu_user', cpu.user);
    PerformanceMonitor.recordMetric('cpu_system', cpu.system);
    
    Logger.debug('System metrics recorded', {
      memory,
      cpu,
      uptime: this.getUptime()
    });
  }
}

// Initialize default health checks
HealthChecker.registerCheck('database', async () => {
  try {
    // This would be replaced with actual database ping
    // await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
});

HealthChecker.registerCheck('redis', async () => {
  try {
    // This would be replaced with actual Redis ping
    // await redis.ping();
    return true;
  } catch {
    return false;
  }
});

HealthChecker.registerCheck('external_apis', async () => {
  try {
    // Check critical external APIs (Stripe, email service, etc.)
    return true;
  } catch {
    return false;
  }
});

// Export monitoring utilities
export {
  PerformanceMonitor,
  Logger,
  HealthChecker,
  RequestTracker,
  ErrorTracker,
  BusinessMetrics,
  DatabaseMonitor,
  SystemMonitor
};