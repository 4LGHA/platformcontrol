import { Redis } from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { Logger, PerformanceMonitor } from './monitoring';

// Cache configuration
interface CacheConfig {
  ttl: number; // Time to live in seconds
  prefix?: string;
  serialize?: boolean;
}

// Redis cache implementation
export class CacheManager {
  private redis: Redis;
  private defaultTTL: number = 3600; // 1 hour

  constructor(redisUrl?: string) {
    this.redis = new Redis(redisUrl || process.env.REDIS_URL || 'redis://localhost:6379');
    
    this.redis.on('error', (error) => {
      Logger.error('Redis connection error', error);
    });
  }

  async get<T>(key: string, config?: CacheConfig): Promise<T | null> {
    const timer = PerformanceMonitor.startTimer('cache_get');
    
    try {
      const prefixedKey = this.getPrefixedKey(key, config?.prefix);
      const value = await this.redis.get(prefixedKey);
      
      timer();
      
      if (!value) {
        return null;
      }

      return config?.serialize !== false ? JSON.parse(value) : value as T;
    } catch (error) {
      timer();
      Logger.error('Cache get error', error as Error, { key });
      return null;
    }
  }

  async set<T>(key: string, value: T, config?: CacheConfig): Promise<boolean> {
    const timer = PerformanceMonitor.startTimer('cache_set');
    
    try {
      const prefixedKey = this.getPrefixedKey(key, config?.prefix);
      const ttl = config?.ttl || this.defaultTTL;
      const serializedValue = config?.serialize !== false ? JSON.stringify(value) : String(value);
      
      await this.redis.setex(prefixedKey, ttl, serializedValue);
      
      timer();
      return true;
    } catch (error) {
      timer();
      Logger.error('Cache set error', error as Error, { key });
      return false;
    }
  }

  async del(key: string, prefix?: string): Promise<boolean> {
    try {
      const prefixedKey = this.getPrefixedKey(key, prefix);
      const result = await this.redis.del(prefixedKey);
      return result > 0;
    } catch (error) {
      Logger.error('Cache delete error', error as Error, { key });
      return false;
    }
  }

  async invalidatePattern(pattern: string): Promise<number> {
    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length === 0) return 0;
      
      const result = await this.redis.del(...keys);
      Logger.info('Cache pattern invalidated', { pattern, keysDeleted: result });
      return result;
    } catch (error) {
      Logger.error('Cache pattern invalidation error', error as Error, { pattern });
      return 0;
    }
  }

  private getPrefixedKey(key: string, prefix?: string): string {
    const defaultPrefix = process.env.CACHE_PREFIX || 'app';
    const finalPrefix = prefix || defaultPrefix;
    return `${finalPrefix}:${key}`;
  }

  async disconnect(): Promise<void> {
    await this.redis.disconnect();
  }
}

// Database query optimization
export class QueryOptimizer {
  private prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  // Optimized user queries
  async findUserWithProfile(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        accounts: {
          select: {
            provider: true,
            providerAccountId: true
          }
        }
      }
    });
  }

  // Optimized product queries with pagination
  async findProductsPaginated(params: {
    page: number;
    limit: number;
    categoryId?: string;
    vendorId?: string;
    status?: string;
    search?: string;
  }) {
    const { page, limit, categoryId, vendorId, status, search } = params;
    const skip = (page - 1) * limit;

    const where: any = {};
    
    if (categoryId) where.categoryId = categoryId;
    if (vendorId) where.vendorId = vendorId;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        include: {
          category: {
            select: { id: true, name: true, slug: true }
          },
          vendor: {
            select: { id: true, name: true }
          }
        },
        orderBy: { createdAt: 'desc' }
      }),
      this.prisma.product.count({ where })
    ]);

    return {
      products,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  // Optimized order queries
  async findOrdersWithItems(params: {
    customerId?: string;
    status?: string;
    dateFrom?: Date;
    dateTo?: Date;
    limit?: number;
  }) {
    const { customerId, status, dateFrom, dateTo, limit = 50 } = params;

    const where: any = {};
    
    if (customerId) where.customerId = customerId;
    if (status) where.status = status;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = dateFrom;
      if (dateTo) where.createdAt.lte = dateTo;
    }

    return this.prisma.order.findMany({
      where,
      take: limit,
      include: {
        items: {
          include: {
            product: {
              select: { id: true, name: true, sku: true, price: true }
            }
          }
        },
        customer: {
          select: { id: true, name: true, email: true }
        },
        payments: {
          select: { id: true, status: true, amount: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  // Bulk operations for better performance
  async bulkUpdateProductStatus(productIds: string[], status: string) {
    return this.prisma.product.updateMany({
      where: {
        id: { in: productIds }
      },
      data: { status }
    });
  }

  async bulkCreateOrderItems(items: any[]) {
    return this.prisma.orderItem.createMany({
      data: items,
      skipDuplicates: true
    });
  }
}

// Memory optimization utilities
export class MemoryOptimizer {
  private static memoryThreshold = 0.85; // 85% memory usage threshold

  static checkMemoryUsage(): {
    usage: number;
    isHigh: boolean;
    details: NodeJS.MemoryUsage;
  } {
    const memUsage = process.memoryUsage();
    const usage = memUsage.heapUsed / memUsage.heapTotal;
    
    return {
      usage,
      isHigh: usage > this.memoryThreshold,
      details: memUsage
    };
  }

  static async forceGarbageCollection(): Promise<void> {
    if (global.gc) {
      global.gc();
      Logger.info('Forced garbage collection');
    } else {
      Logger.warn('Garbage collection not available. Start Node.js with --expose-gc flag');
    }
  }

  static monitorMemory(): void {
    setInterval(() => {
      const memCheck = this.checkMemoryUsage();
      
      if (memCheck.isHigh) {
        Logger.warn('High memory usage detected', {
          usage: `${(memCheck.usage * 100).toFixed(2)}%`,
          details: memCheck.details
        });
        
        // Force garbage collection if available
        this.forceGarbageCollection();
      }
      
      PerformanceMonitor.recordMetric('memory_usage_percentage', memCheck.usage * 100);
    }, 30000); // Check every 30 seconds
  }
}

// Connection pool optimization
export class ConnectionPoolOptimizer {
  static optimizePrismaPool(prisma: PrismaClient) {
    // Monitor connection pool
    setInterval(async () => {
      try {
        // This would need to be implemented based on Prisma's connection pool metrics
        // For now, we'll simulate the monitoring
        const poolStats = {
          total: 10,
          idle: 5,
          active: 3,
          waiting: 0
        };
        
        PerformanceMonitor.recordMetric('db_pool_total', poolStats.total);
        PerformanceMonitor.recordMetric('db_pool_idle', poolStats.idle);
        PerformanceMonitor.recordMetric('db_pool_active', poolStats.active);
        PerformanceMonitor.recordMetric('db_pool_waiting', poolStats.waiting);
        
        if (poolStats.waiting > 5) {
          Logger.warn('High database connection pool wait queue', poolStats);
        }
      } catch (error) {
        Logger.error('Connection pool monitoring error', error as Error);
      }
    }, 60000); // Check every minute
  }
}

// Response compression and optimization
export class ResponseOptimizer {
  static compressResponse(data: any, threshold: number = 1024): {
    compressed: boolean;
    data: any;
    originalSize: number;
    compressedSize?: number;
  } {
    const originalSize = JSON.stringify(data).length;
    
    if (originalSize < threshold) {
      return {
        compressed: false,
        data,
        originalSize
      };
    }

    // In a real implementation, you would use compression libraries like zlib
    // For now, we'll simulate compression by removing unnecessary fields
    const optimizedData = this.removeEmptyFields(data);
    const compressedSize = JSON.stringify(optimizedData).length;
    
    return {
      compressed: true,
      data: optimizedData,
      originalSize,
      compressedSize
    };
  }

  private static removeEmptyFields(obj: any): any {
    if (Array.isArray(obj)) {
      return obj.map(item => this.removeEmptyFields(item));
    }
    
    if (obj !== null && typeof obj === 'object') {
      const cleaned: any = {};
      
      for (const [key, value] of Object.entries(obj)) {
        if (value !== null && value !== undefined && value !== '') {
          cleaned[key] = this.removeEmptyFields(value);
        }
      }
      
      return cleaned;
    }
    
    return obj;
  }
}

// Image optimization utilities
export class ImageOptimizer {
  static generateResponsiveImageSizes(baseUrl: string, sizes: number[] = [320, 640, 768, 1024, 1280]): {
    srcSet: string;
    sizes: string;
  } {
    const srcSet = sizes
      .map(size => `${baseUrl}?w=${size} ${size}w`)
      .join(', ');
    
    const sizesAttr = [
      '(max-width: 320px) 320px',
      '(max-width: 640px) 640px',
      '(max-width: 768px) 768px',
      '(max-width: 1024px) 1024px',
      '1280px'
    ].join(', ');
    
    return { srcSet, sizes: sizesAttr };
  }

  static optimizeImageUrl(url: string, options: {
    width?: number;
    height?: number;
    quality?: number;
    format?: 'webp' | 'jpg' | 'png';
  } = {}): string {
    const params = new URLSearchParams();
    
    if (options.width) params.set('w', options.width.toString());
    if (options.height) params.set('h', options.height.toString());
    if (options.quality) params.set('q', options.quality.toString());
    if (options.format) params.set('f', options.format);
    
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}${params.toString()}`;
  }
}

// Initialize performance monitoring
export function initializePerformanceOptimizations() {
  Logger.info('Initializing performance optimizations...');
  
  // Start memory monitoring
  MemoryOptimizer.monitorMemory();
  
  // Log initialization
  Logger.info('Performance optimizations initialized');
}

// Export all optimization utilities
export {
  CacheManager,
  QueryOptimizer,
  MemoryOptimizer,
  ConnectionPoolOptimizer,
  ResponseOptimizer,
  ImageOptimizer,
  initializePerformanceOptimizations
};