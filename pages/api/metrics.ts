import { NextApiRequest, NextApiResponse } from 'next';
import { PerformanceMonitor, BusinessMetrics, SystemMonitor } from '@/lib/monitoring';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Check if request is from Prometheus (Accept header)
    const acceptHeader = req.headers.accept;
    const isPrometheusRequest = acceptHeader?.includes('text/plain') || 
                               req.query.format === 'prometheus';

    if (isPrometheusRequest) {
      // Return Prometheus format
      const prometheusMetrics = generatePrometheusMetrics();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(200).send(prometheusMetrics);
    } else {
      // Return JSON format for dashboards
      const jsonMetrics = {
        timestamp: new Date().toISOString(),
        performance: PerformanceMonitor.getMetrics(),
        business: BusinessMetrics.getMetrics(),
        system: {
          memory: SystemMonitor.getMemoryUsage(),
          uptime: SystemMonitor.getUptime(),
          cpu: SystemMonitor.getCPUUsage()
        }
      };
      
      res.status(200).json(jsonMetrics);
    }
  } catch (error) {
    console.error('Metrics endpoint failed:', error);
    res.status(500).json({ error: 'Failed to retrieve metrics' });
  }
}

function generatePrometheusMetrics(): string {
  const performanceMetrics = PerformanceMonitor.getMetrics();
  const businessMetrics = BusinessMetrics.getMetrics();
  const systemMetrics = {
    memory: SystemMonitor.getMemoryUsage(),
    uptime: SystemMonitor.getUptime()
  };

  let output = '';

  // Performance metrics
  for (const [name, stats] of Object.entries(performanceMetrics)) {
    const metricName = name.replace(/[^a-zA-Z0-9_]/g, '_');
    
    output += `# HELP ${metricName}_avg Average ${name} duration in milliseconds\n`;
    output += `# TYPE ${metricName}_avg gauge\n`;
    output += `${metricName}_avg ${stats.avg}\n\n`;
    
    output += `# HELP ${metricName}_min Minimum ${name} duration in milliseconds\n`;
    output += `# TYPE ${metricName}_min gauge\n`;
    output += `${metricName}_min ${stats.min}\n\n`;
    
    output += `# HELP ${metricName}_max Maximum ${name} duration in milliseconds\n`;
    output += `# TYPE ${metricName}_max gauge\n`;
    output += `${metricName}_max ${stats.max}\n\n`;
    
    output += `# HELP ${metricName}_count Total ${name} count\n`;
    output += `# TYPE ${metricName}_count counter\n`;
    output += `${metricName}_count ${stats.count}\n\n`;
  }

  // Business metrics
  for (const [name, value] of Object.entries(businessMetrics)) {
    const metricName = `business_${name.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    
    output += `# HELP ${metricName} Business metric: ${name}\n`;
    output += `# TYPE ${metricName} counter\n`;
    output += `${metricName} ${value}\n\n`;
  }

  // System metrics
  output += `# HELP nodejs_memory_rss_bytes Process resident memory size in bytes\n`;
  output += `# TYPE nodejs_memory_rss_bytes gauge\n`;
  output += `nodejs_memory_rss_bytes ${systemMetrics.memory.rss}\n\n`;

  output += `# HELP nodejs_memory_heap_used_bytes Process heap memory used in bytes\n`;
  output += `# TYPE nodejs_memory_heap_used_bytes gauge\n`;
  output += `nodejs_memory_heap_used_bytes ${systemMetrics.memory.heapUsed}\n\n`;

  output += `# HELP nodejs_memory_heap_total_bytes Process heap memory total in bytes\n`;
  output += `# TYPE nodejs_memory_heap_total_bytes gauge\n`;
  output += `nodejs_memory_heap_total_bytes ${systemMetrics.memory.heapTotal}\n\n`;

  output += `# HELP nodejs_uptime_seconds Process uptime in seconds\n`;
  output += `# TYPE nodejs_uptime_seconds gauge\n`;
  output += `nodejs_uptime_seconds ${systemMetrics.uptime}\n\n`;

  return output;
}