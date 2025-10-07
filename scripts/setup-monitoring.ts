#!/usr/bin/env ts-node

import { promises as fs } from 'fs';
import path from 'path';
import { Logger } from '../lib/monitoring';

interface MonitoringConfig {
  prometheus: {
    enabled: boolean;
    port: number;
    scrapeInterval: string;
  };
  grafana: {
    enabled: boolean;
    port: number;
    adminPassword: string;
  };
  loki: {
    enabled: boolean;
    port: number;
    retentionPeriod: string;
  };
  alerting: {
    enabled: boolean;
    webhookUrl?: string;
    slackChannel?: string;
  };
}

const defaultConfig: MonitoringConfig = {
  prometheus: {
    enabled: true,
    port: 9090,
    scrapeInterval: '15s'
  },
  grafana: {
    enabled: true,
    port: 3001,
    adminPassword: process.env.GRAFANA_ADMIN_PASSWORD || 'admin123'
  },
  loki: {
    enabled: true,
    port: 3100,
    retentionPeriod: '168h' // 7 days
  },
  alerting: {
    enabled: true,
    webhookUrl: process.env.ALERT_WEBHOOK_URL,
    slackChannel: process.env.SLACK_ALERT_CHANNEL
  }
};

async function setupMonitoring() {
  Logger.setContext('MonitoringSetup');
  Logger.info('Starting monitoring setup...');

  try {
    // Create monitoring directories
    await createDirectories();
    
    // Generate configuration files
    await generatePrometheusConfig();
    await generateGrafanaDashboards();
    await generateAlertingRules();
    await generateDockerComposeOverride();
    
    // Setup log rotation
    await setupLogRotation();
    
    Logger.info('Monitoring setup completed successfully!');
    
    console.log('\n🎉 Monitoring setup complete!');
    console.log('\nNext steps:');
    console.log('1. Run: docker-compose up -d');
    console.log('2. Access Grafana at: http://localhost:3001');
    console.log('3. Access Prometheus at: http://localhost:9090');
    console.log('4. Check application health at: http://localhost:3000/api/health');
    console.log('5. View metrics at: http://localhost:3000/api/metrics');
    
  } catch (error) {
    Logger.error('Monitoring setup failed', error as Error);
    process.exit(1);
  }
}

async function createDirectories() {
  const directories = [
    'monitoring/dashboards',
    'monitoring/alerts',
    'monitoring/data/prometheus',
    'monitoring/data/grafana',
    'monitoring/data/loki',
    'logs'
  ];

  for (const dir of directories) {
    await fs.mkdir(dir, { recursive: true });
    Logger.info(`Created directory: ${dir}`);
  }
}

async function generatePrometheusConfig() {
  const config = `
global:
  scrape_interval: ${defaultConfig.prometheus.scrapeInterval}
  evaluation_interval: 15s

rule_files:
  - "alerts/*.yml"

alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - alertmanager:9093

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']

  - job_name: 'nextjs-app'
    static_configs:
      - targets: ['app:3000']
    metrics_path: '/api/metrics'
    scrape_interval: 30s

  - job_name: 'nextjs-health'
    static_configs:
      - targets: ['app:3000']
    metrics_path: '/api/health'
    scrape_interval: 10s

  - job_name: 'postgres'
    static_configs:
      - targets: ['postgres_exporter:9187']

  - job_name: 'redis'
    static_configs:
      - targets: ['redis_exporter:9121']

  - job_name: 'nginx'
    static_configs:
      - targets: ['nginx:9113']

  - job_name: 'node-exporter'
    static_configs:
      - targets: ['node-exporter:9100']

  - job_name: 'cadvisor'
    static_configs:
      - targets: ['cadvisor:8080']
`;

  await fs.writeFile('monitoring/prometheus.yml', config.trim());
  Logger.info('Generated Prometheus configuration');
}

async function generateGrafanaDashboards() {
  // Application Overview Dashboard
  const appDashboard = {
    dashboard: {
      id: null,
      title: "Application Overview",
      tags: ["nextjs", "application"],
      timezone: "browser",
      panels: [
        {
          id: 1,
          title: "Request Rate",
          type: "graph",
          targets: [
            {
              expr: "rate(request_duration_count[5m])",
              legendFormat: "{{method}} {{status}}"
            }
          ],
          gridPos: { h: 8, w: 12, x: 0, y: 0 }
        },
        {
          id: 2,
          title: "Response Time",
          type: "graph",
          targets: [
            {
              expr: "histogram_quantile(0.95, rate(request_duration_bucket[5m]))",
              legendFormat: "95th percentile"
            },
            {
              expr: "histogram_quantile(0.50, rate(request_duration_bucket[5m]))",
              legendFormat: "50th percentile"
            }
          ],
          gridPos: { h: 8, w: 12, x: 12, y: 0 }
        },
        {
          id: 3,
          title: "Error Rate",
          type: "graph",
          targets: [
            {
              expr: "rate(request_duration_count{status=~\"5..\"}[5m])",
              legendFormat: "5xx errors"
            },
            {
              expr: "rate(request_duration_count{status=~\"4..\"}[5m])",
              legendFormat: "4xx errors"
            }
          ],
          gridPos: { h: 8, w: 12, x: 0, y: 8 }
        },
        {
          id: 4,
          title: "Memory Usage",
          type: "graph",
          targets: [
            {
              expr: "nodejs_memory_heap_used_bytes",
              legendFormat: "Heap Used"
            },
            {
              expr: "nodejs_memory_heap_total_bytes",
              legendFormat: "Heap Total"
            }
          ],
          gridPos: { h: 8, w: 12, x: 12, y: 8 }
        }
      ],
      time: {
        from: "now-1h",
        to: "now"
      },
      refresh: "30s"
    }
  };

  await fs.writeFile(
    'monitoring/dashboards/application-overview.json',
    JSON.stringify(appDashboard, null, 2)
  );

  // Business Metrics Dashboard
  const businessDashboard = {
    dashboard: {
      id: null,
      title: "Business Metrics",
      tags: ["business", "revenue"],
      timezone: "browser",
      panels: [
        {
          id: 1,
          title: "Revenue",
          type: "stat",
          targets: [
            {
              expr: "business_revenue_total",
              legendFormat: "Total Revenue"
            }
          ],
          gridPos: { h: 8, w: 6, x: 0, y: 0 }
        },
        {
          id: 2,
          title: "Orders",
          type: "stat",
          targets: [
            {
              expr: "business_orders_total",
              legendFormat: "Total Orders"
            }
          ],
          gridPos: { h: 8, w: 6, x: 6, y: 0 }
        },
        {
          id: 3,
          title: "Active Users",
          type: "stat",
          targets: [
            {
              expr: "business_active_users",
              legendFormat: "Active Users"
            }
          ],
          gridPos: { h: 8, w: 6, x: 12, y: 0 }
        },
        {
          id: 4,
          title: "Conversion Rate",
          type: "stat",
          targets: [
            {
              expr: "business_conversion_rate",
              legendFormat: "Conversion Rate"
            }
          ],
          gridPos: { h: 8, w: 6, x: 18, y: 0 }
        }
      ],
      time: {
        from: "now-24h",
        to: "now"
      },
      refresh: "1m"
    }
  };

  await fs.writeFile(
    'monitoring/dashboards/business-metrics.json',
    JSON.stringify(businessDashboard, null, 2)
  );

  Logger.info('Generated Grafana dashboards');
}

async function generateAlertingRules() {
  const alertRules = `
groups:
  - name: application.rules
    rules:
      - alert: HighErrorRate
        expr: rate(request_duration_count{status=~"5.."}[5m]) > 0.1
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
          description: "Error rate is {{ $value }} errors per second"

      - alert: HighResponseTime
        expr: histogram_quantile(0.95, rate(request_duration_bucket[5m])) > 1000
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High response time detected"
          description: "95th percentile response time is {{ $value }}ms"

      - alert: HighMemoryUsage
        expr: nodejs_memory_heap_used_bytes / nodejs_memory_heap_total_bytes > 0.9
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High memory usage detected"
          description: "Memory usage is {{ $value | humanizePercentage }}"

      - alert: ApplicationDown
        expr: up{job="nextjs-app"} == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "Application is down"
          description: "The application has been down for more than 1 minute"

      - alert: DatabaseConnectionFailed
        expr: up{job="postgres"} == 0
        for: 30s
        labels:
          severity: critical
        annotations:
          summary: "Database connection failed"
          description: "Cannot connect to the database"

  - name: business.rules
    rules:
      - alert: LowConversionRate
        expr: business_conversion_rate < 0.02
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "Low conversion rate detected"
          description: "Conversion rate is {{ $value | humanizePercentage }}"

      - alert: RevenueDropped
        expr: rate(business_revenue_total[1h]) < rate(business_revenue_total[1h] offset 24h) * 0.5
        for: 15m
        labels:
          severity: critical
        annotations:
          summary: "Significant revenue drop detected"
          description: "Revenue has dropped significantly compared to yesterday"
`;

  await fs.writeFile('monitoring/alerts/application.yml', alertRules.trim());
  Logger.info('Generated alerting rules');
}

async function generateDockerComposeOverride() {
  const override = `
version: '3.8'

services:
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
      - ./monitoring/alerts:/etc/prometheus/alerts
      - prometheus_data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
      - '--web.console.libraries=/etc/prometheus/console_libraries'
      - '--web.console.templates=/etc/prometheus/consoles'
      - '--storage.tsdb.retention.time=200h'
      - '--web.enable-lifecycle'
    networks:
      - app-network

  grafana:
    image: grafana/grafana:latest
    container_name: grafana
    ports:
      - "3001:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${defaultConfig.grafana.adminPassword}
    volumes:
      - grafana_data:/var/lib/grafana
      - ./monitoring/dashboards:/etc/grafana/provisioning/dashboards
    networks:
      - app-network

  alertmanager:
    image: prom/alertmanager:latest
    container_name: alertmanager
    ports:
      - "9093:9093"
    volumes:
      - ./monitoring/alertmanager.yml:/etc/alertmanager/alertmanager.yml
    networks:
      - app-network

  node-exporter:
    image: prom/node-exporter:latest
    container_name: node-exporter
    ports:
      - "9100:9100"
    volumes:
      - /proc:/host/proc:ro
      - /sys:/host/sys:ro
      - /:/rootfs:ro
    command:
      - '--path.procfs=/host/proc'
      - '--path.rootfs=/rootfs'
      - '--path.sysfs=/host/sys'
      - '--collector.filesystem.mount-points-exclude=^/(sys|proc|dev|host|etc)($$|/)'
    networks:
      - app-network

volumes:
  prometheus_data:
  grafana_data:
`;

  await fs.writeFile('docker-compose.monitoring.yml', override.trim());
  Logger.info('Generated Docker Compose monitoring override');
}

async function setupLogRotation() {
  const logrotateConfig = `
/app/logs/*.log {
    daily
    missingok
    rotate 7
    compress
    delaycompress
    notifempty
    create 644 node node
    postrotate
        /usr/bin/docker kill -s USR1 \$(docker ps -q --filter name=app) 2>/dev/null || true
    endscript
}
`;

  await fs.writeFile('monitoring/logrotate.conf', logrotateConfig.trim());
  Logger.info('Generated log rotation configuration');
}

// Run the setup if this script is executed directly
if (require.main === module) {
  setupMonitoring().catch(console.error);
}

export { setupMonitoring, defaultConfig };