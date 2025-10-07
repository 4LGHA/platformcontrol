import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth-config';
import { z } from 'zod';

// Validation schemas
const cacheActionSchema = z.object({
  action: z.enum(['clear', 'refresh', 'get', 'set', 'delete']),
  key: z.string().optional(),
  value: z.any().optional(),
  ttl: z.number().optional(),
  pattern: z.string().optional(),
});

// In-memory cache simulation (in production, use Redis or similar)
const cache = new Map<string, { value: any; expires: number }>();

// Cache utility functions
function getCacheItem(key: string) {
  const item = cache.get(key);
  if (!item) return null;
  
  if (Date.now() > item.expires) {
    cache.delete(key);
    return null;
  }
  
  return item.value;
}

function setCacheItem(key: string, value: any, ttl: number = 3600) {
  cache.set(key, {
    value,
    expires: Date.now() + (ttl * 1000),
  });
}

function deleteCacheItem(key: string) {
  return cache.delete(key);
}

function clearCache(pattern?: string) {
  if (!pattern) {
    cache.clear();
    return cache.size;
  }
  
  let deletedCount = 0;
  const regex = new RegExp(pattern);
  
  for (const key of cache.keys()) {
    if (regex.test(key)) {
      cache.delete(key);
      deletedCount++;
    }
  }
  
  return deletedCount;
}

function getCacheStats() {
  const now = Date.now();
  let activeKeys = 0;
  let expiredKeys = 0;
  
  for (const [key, item] of cache.entries()) {
    if (now > item.expires) {
      expiredKeys++;
    } else {
      activeKeys++;
    }
  }
  
  return {
    totalKeys: cache.size,
    activeKeys,
    expiredKeys,
    memoryUsage: process.memoryUsage(),
  };
}

// GET /api/system/cache - Get cache statistics and items
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');
    const pattern = searchParams.get('pattern');

    if (key) {
      // Get specific cache item
      const value = getCacheItem(key);
      return NextResponse.json({
        key,
        value,
        exists: value !== null,
      });
    }

    if (pattern) {
      // Get cache items matching pattern
      const regex = new RegExp(pattern);
      const matchingItems: Record<string, any> = {};
      
      for (const [cacheKey, item] of cache.entries()) {
        if (regex.test(cacheKey) && Date.now() <= item.expires) {
          matchingItems[cacheKey] = item.value;
        }
      }
      
      return NextResponse.json({
        pattern,
        items: matchingItems,
        count: Object.keys(matchingItems).length,
      });
    }

    // Get cache statistics
    const stats = getCacheStats();
    
    return NextResponse.json({
      stats,
      keys: Array.from(cache.keys()).slice(0, 100), // Limit to first 100 keys
    });

  } catch (error) {
    console.error('Error fetching cache data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/system/cache - Perform cache operations
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const data = cacheActionSchema.parse(body);

    let result: any = {};

    switch (data.action) {
      case 'clear':
        const deletedCount = clearCache(data.pattern);
        result = {
          message: data.pattern 
            ? `Cleared ${deletedCount} cache items matching pattern: ${data.pattern}`
            : 'Cache cleared successfully',
          deletedCount,
        };
        break;

      case 'get':
        if (!data.key) {
          return NextResponse.json({ error: 'Key is required for get action' }, { status: 400 });
        }
        const value = getCacheItem(data.key);
        result = {
          key: data.key,
          value,
          exists: value !== null,
        };
        break;

      case 'set':
        if (!data.key || data.value === undefined) {
          return NextResponse.json({ error: 'Key and value are required for set action' }, { status: 400 });
        }
        setCacheItem(data.key, data.value, data.ttl || 3600);
        result = {
          message: `Cache item set successfully`,
          key: data.key,
          ttl: data.ttl || 3600,
        };
        break;

      case 'delete':
        if (!data.key) {
          return NextResponse.json({ error: 'Key is required for delete action' }, { status: 400 });
        }
        const deleted = deleteCacheItem(data.key);
        result = {
          message: deleted ? 'Cache item deleted successfully' : 'Cache item not found',
          key: data.key,
          deleted,
        };
        break;

      case 'refresh':
        // Simulate cache refresh by clearing expired items
        const stats = getCacheStats();
        const expiredKeys: string[] = [];
        
        for (const [key, item] of cache.entries()) {
          if (Date.now() > item.expires) {
            cache.delete(key);
            expiredKeys.push(key);
          }
        }
        
        result = {
          message: 'Cache refreshed successfully',
          expiredKeysRemoved: expiredKeys.length,
          expiredKeys: expiredKeys.slice(0, 10), // Show first 10 expired keys
        };
        break;

      default:
        return NextResponse.json({ error: 'Invalid cache action' }, { status: 400 });
    }

    return NextResponse.json(result);

  } catch (error) {
    console.error('Error performing cache operation:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE /api/system/cache - Clear all cache or specific patterns
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const pattern = searchParams.get('pattern');
    const key = searchParams.get('key');

    if (key) {
      // Delete specific key
      const deleted = deleteCacheItem(key);
      return NextResponse.json({
        message: deleted ? 'Cache item deleted successfully' : 'Cache item not found',
        key,
        deleted,
      });
    }

    // Clear cache with optional pattern
    const deletedCount = clearCache(pattern || undefined);
    
    return NextResponse.json({
      message: pattern 
        ? `Cleared ${deletedCount} cache items matching pattern: ${pattern}`
        : 'All cache cleared successfully',
      deletedCount,
    });

  } catch (error) {
    console.error('Error clearing cache:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}