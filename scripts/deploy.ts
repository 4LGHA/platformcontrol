#!/usr/bin/env ts-node

import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

interface DeploymentConfig {
  environment: 'staging' | 'production';
  dockerRegistry: string;
  kubernetesNamespace: string;
  backupEnabled: boolean;
  monitoringEnabled: boolean;
  rollbackOnFailure: boolean;
  healthCheckTimeout: number;
  maxReplicas: number;
  minReplicas: number;
}

interface DeploymentResult {
  success: boolean;
  deploymentId: string;
  timestamp: string;
  version: string;
  rollbackId?: string;
  errors?: string[];
}

class DeploymentManager {
  private config: DeploymentConfig;
  private deploymentId: string;
  private startTime: Date;

  constructor(config: DeploymentConfig) {
    this.config = config;
    this.deploymentId = this.generateDeploymentId();
    this.startTime = new Date();
  }

  private generateDeploymentId(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const hash = crypto.randomBytes(4).toString('hex');
    return `deploy-${timestamp}-${hash}`;
  }

  private log(message: string, level: 'info' | 'warn' | 'error' = 'info'): void {
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [${level.toUpperCase()}] [${this.deploymentId}]`;
    console.log(`${prefix} ${message}`);
  }

  private async executeCommand(command: string, description: string): Promise<string> {
    this.log(`Executing: ${description}`);
    try {
      const output = execSync(command, { 
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 300000 // 5 minutes timeout
      });
      this.log(`✅ ${description} completed successfully`);
      return output;
    } catch (error: any) {
      this.log(`❌ ${description} failed: ${error.message}`, 'error');
      throw error;
    }
  }

  private async validateEnvironment(): Promise<void> {
    this.log('🔍 Validating deployment environment...');

    // Check required environment variables
    const requiredEnvVars = [
      'DATABASE_URL',
      'REDIS_URL',
      'JWT_SECRET',
      'NEXTAUTH_SECRET',
      'STRIPE_SECRET_KEY'
    ];

    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    if (missingVars.length > 0) {
      throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
    }

    // Check Docker availability
    try {
      await this.executeCommand('docker --version', 'Docker version check');
    } catch (error) {
      throw new Error('Docker is not available or not installed');
    }

    // Check Kubernetes availability (if using K8s)
    if (this.config.environment === 'production') {
      try {
        await this.executeCommand('kubectl version --client', 'Kubernetes client check');
      } catch (error) {
        this.log('⚠️ Kubernetes not available, using Docker Compose deployment', 'warn');
      }
    }

    this.log('✅ Environment validation completed');
  }

  private async runTests(): Promise<void> {
    this.log('🧪 Running test suite...');
    
    try {
      await this.executeCommand('npm run test:ci', 'Unit tests');
      await this.executeCommand('npm run test:e2e', 'End-to-end tests');
      await this.executeCommand('npm run lint', 'Code linting');
      await this.executeCommand('npm run type-check', 'Type checking');
    } catch (error) {
      throw new Error('Tests failed. Deployment aborted.');
    }

    this.log('✅ All tests passed');
  }

  private async buildApplication(): Promise<string> {
    this.log('🏗️ Building application...');

    // Get current version
    const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const version = packageJson.version;

    // Build Next.js application
    await this.executeCommand('npm run build', 'Next.js build');

    // Build Docker image
    const imageTag = `${this.config.dockerRegistry}/platform-app:${version}-${this.deploymentId}`;
    await this.executeCommand(
      `docker build -t ${imageTag} .`,
      'Docker image build'
    );

    // Push to registry
    await this.executeCommand(
      `docker push ${imageTag}`,
      'Docker image push'
    );

    this.log(`✅ Application built and pushed: ${imageTag}`);
    return imageTag;
  }

  private async createBackup(): Promise<string | null> {
    if (!this.config.backupEnabled) {
      this.log('⏭️ Backup disabled, skipping...');
      return null;
    }

    this.log('💾 Creating database backup...');

    const backupId = `backup-${this.deploymentId}`;
    const backupFile = `backups/${backupId}.sql`;

    // Ensure backup directory exists
    if (!fs.existsSync('backups')) {
      fs.mkdirSync('backups', { recursive: true });
    }

    try {
      // Create database backup
      await this.executeCommand(
        `pg_dump ${process.env.DATABASE_URL} > ${backupFile}`,
        'Database backup'
      );

      // Compress backup
      await this.executeCommand(
        `gzip ${backupFile}`,
        'Backup compression'
      );

      this.log(`✅ Backup created: ${backupFile}.gz`);
      return `${backupFile}.gz`;
    } catch (error) {
      this.log('⚠️ Backup creation failed, continuing deployment...', 'warn');
      return null;
    }
  }

  private async deployToStaging(imageTag: string): Promise<void> {
    this.log('🚀 Deploying to staging environment...');

    // Update docker-compose.staging.yml
    const composeContent = `
version: '3.8'

services:
  app:
    image: ${imageTag}
    environment:
      - NODE_ENV=staging
      - DATABASE_URL=\${DATABASE_URL}
      - REDIS_URL=\${REDIS_URL}
      - JWT_SECRET=\${JWT_SECRET}
      - NEXTAUTH_SECRET=\${NEXTAUTH_SECRET}
    ports:
      - "3000:3000"
    depends_on:
      - postgres
      - redis
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  postgres:
    image: postgres:15-alpine
    environment:
      - POSTGRES_DB=platform_staging
      - POSTGRES_USER=\${DB_USER}
      - POSTGRES_PASSWORD=\${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

volumes:
  postgres_data:
  redis_data:
`;

    fs.writeFileSync('docker-compose.staging.yml', composeContent);

    // Deploy using Docker Compose
    await this.executeCommand(
      'docker-compose -f docker-compose.staging.yml up -d',
      'Staging deployment'
    );
  }

  private async deployToProduction(imageTag: string): Promise<void> {
    this.log('🚀 Deploying to production environment...');

    // Check if Kubernetes is available
    try {
      await this.executeCommand('kubectl version --client', 'Kubernetes check');
      await this.deployToKubernetes(imageTag);
    } catch (error) {
      this.log('⚠️ Kubernetes not available, using Docker Compose', 'warn');
      await this.deployToDockerCompose(imageTag);
    }
  }

  private async deployToKubernetes(imageTag: string): Promise<void> {
    this.log('☸️ Deploying to Kubernetes...');

    // Create Kubernetes manifests
    const deploymentManifest = `
apiVersion: apps/v1
kind: Deployment
metadata:
  name: platform-app
  namespace: ${this.config.kubernetesNamespace}
  labels:
    app: platform-app
    version: ${this.deploymentId}
spec:
  replicas: ${this.config.minReplicas}
  selector:
    matchLabels:
      app: platform-app
  template:
    metadata:
      labels:
        app: platform-app
        version: ${this.deploymentId}
    spec:
      containers:
      - name: app
        image: ${imageTag}
        ports:
        - containerPort: 3000
        env:
        - name: NODE_ENV
          value: "production"
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: platform-secrets
              key: database-url
        - name: REDIS_URL
          valueFrom:
            secretKeyRef:
              name: platform-secrets
              key: redis-url
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: platform-app-service
  namespace: ${this.config.kubernetesNamespace}
spec:
  selector:
    app: platform-app
  ports:
  - protocol: TCP
    port: 80
    targetPort: 3000
  type: LoadBalancer
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: platform-app-hpa
  namespace: ${this.config.kubernetesNamespace}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: platform-app
  minReplicas: ${this.config.minReplicas}
  maxReplicas: ${this.config.maxReplicas}
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
`;

    fs.writeFileSync('k8s-deployment.yaml', deploymentManifest);

    // Apply Kubernetes manifests
    await this.executeCommand(
      `kubectl apply -f k8s-deployment.yaml`,
      'Kubernetes deployment'
    );

    // Wait for rollout to complete
    await this.executeCommand(
      `kubectl rollout status deployment/platform-app -n ${this.config.kubernetesNamespace} --timeout=600s`,
      'Deployment rollout'
    );
  }

  private async deployToDockerCompose(imageTag: string): Promise<void> {
    this.log('🐳 Deploying with Docker Compose...');

    // Update production docker-compose file
    const composeContent = `
version: '3.8'

services:
  app:
    image: ${imageTag}
    restart: unless-stopped
    environment:
      - NODE_ENV=production
      - DATABASE_URL=\${DATABASE_URL}
      - REDIS_URL=\${REDIS_URL}
      - JWT_SECRET=\${JWT_SECRET}
      - NEXTAUTH_SECRET=\${NEXTAUTH_SECRET}
    ports:
      - "3000:3000"
    depends_on:
      - postgres
      - redis
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    deploy:
      replicas: ${this.config.minReplicas}
      resources:
        limits:
          memory: 1G
          cpus: '0.5'

  postgres:
    image: postgres:15-alpine
    restart: unless-stopped
    environment:
      - POSTGRES_DB=platform_production
      - POSTGRES_USER=\${DB_USER}
      - POSTGRES_PASSWORD=\${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./backups:/backups
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx:/etc/nginx/conf.d
      - ./ssl:/etc/ssl/certs
    depends_on:
      - app

volumes:
  postgres_data:
  redis_data:
`;

    fs.writeFileSync('docker-compose.production.yml', composeContent);

    // Deploy using Docker Compose
    await this.executeCommand(
      'docker-compose -f docker-compose.production.yml up -d',
      'Production deployment'
    );
  }

  private async runHealthChecks(): Promise<void> {
    this.log('🏥 Running health checks...');

    const maxAttempts = this.config.healthCheckTimeout / 10;
    let attempts = 0;

    while (attempts < maxAttempts) {
      try {
        const response = await fetch('http://localhost:3000/api/health');
        if (response.ok) {
          this.log('✅ Health check passed');
          return;
        }
      } catch (error) {
        // Continue trying
      }

      attempts++;
      await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
    }

    throw new Error('Health checks failed after timeout');
  }

  private async setupMonitoring(): Promise<void> {
    if (!this.config.monitoringEnabled) {
      this.log('⏭️ Monitoring disabled, skipping...');
      return;
    }

    this.log('📊 Setting up monitoring...');

    try {
      // Start monitoring services
      await this.executeCommand(
        'docker-compose -f docker-compose.monitoring.yml up -d',
        'Monitoring services startup'
      );

      // Wait for services to be ready
      await new Promise(resolve => setTimeout(resolve, 30000));

      // Configure Grafana dashboards
      await this.executeCommand(
        'ts-node scripts/setup-monitoring.ts',
        'Monitoring configuration'
      );

      this.log('✅ Monitoring setup completed');
    } catch (error) {
      this.log('⚠️ Monitoring setup failed, continuing...', 'warn');
    }
  }

  private async rollback(backupFile: string | null): Promise<void> {
    if (!this.config.rollbackOnFailure) {
      this.log('⏭️ Rollback disabled, manual intervention required', 'error');
      return;
    }

    this.log('🔄 Rolling back deployment...');

    try {
      // Stop current deployment
      if (this.config.environment === 'production') {
        await this.executeCommand(
          'docker-compose -f docker-compose.production.yml down',
          'Stop current deployment'
        );
      } else {
        await this.executeCommand(
          'docker-compose -f docker-compose.staging.yml down',
          'Stop current deployment'
        );
      }

      // Restore database backup if available
      if (backupFile && fs.existsSync(backupFile)) {
        await this.executeCommand(
          `gunzip -c ${backupFile} | psql ${process.env.DATABASE_URL}`,
          'Database restore'
        );
      }

      // Start previous version (this would need to be implemented based on your versioning strategy)
      this.log('⚠️ Manual rollback to previous version required', 'warn');

    } catch (error) {
      this.log(`❌ Rollback failed: ${error}`, 'error');
    }
  }

  private generateDeploymentReport(result: DeploymentResult): void {
    const duration = Date.now() - this.startTime.getTime();
    const report = {
      ...result,
      duration: `${Math.round(duration / 1000)}s`,
      environment: this.config.environment,
      deploymentId: this.deploymentId
    };

    const reportPath = `deployment-reports/${this.deploymentId}.json`;
    
    // Ensure reports directory exists
    if (!fs.existsSync('deployment-reports')) {
      fs.mkdirSync('deployment-reports', { recursive: true });
    }

    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    this.log(`📋 Deployment report saved: ${reportPath}`);
  }

  async deploy(): Promise<DeploymentResult> {
    const result: DeploymentResult = {
      success: false,
      deploymentId: this.deploymentId,
      timestamp: this.startTime.toISOString(),
      version: '',
      errors: []
    };

    let backupFile: string | null = null;

    try {
      this.log(`🚀 Starting deployment ${this.deploymentId} to ${this.config.environment}`);

      // Pre-deployment steps
      await this.validateEnvironment();
      await this.runTests();
      backupFile = await this.createBackup();

      // Build and deploy
      const imageTag = await this.buildApplication();
      result.version = imageTag;

      if (this.config.environment === 'staging') {
        await this.deployToStaging(imageTag);
      } else {
        await this.deployToProduction(imageTag);
      }

      // Post-deployment steps
      await this.runHealthChecks();
      await this.setupMonitoring();

      result.success = true;
      this.log(`✅ Deployment ${this.deploymentId} completed successfully!`);

    } catch (error: any) {
      result.errors = [error.message];
      this.log(`❌ Deployment ${this.deploymentId} failed: ${error.message}`, 'error');

      // Attempt rollback
      await this.rollback(backupFile);
    }

    this.generateDeploymentReport(result);
    return result;
  }
}

// CLI interface
async function main() {
  const environment = (process.argv[2] as 'staging' | 'production') || 'staging';
  
  const config: DeploymentConfig = {
    environment,
    dockerRegistry: process.env.DOCKER_REGISTRY || 'localhost:5000',
    kubernetesNamespace: process.env.K8S_NAMESPACE || 'platform',
    backupEnabled: process.env.BACKUP_ENABLED !== 'false',
    monitoringEnabled: process.env.MONITORING_ENABLED !== 'false',
    rollbackOnFailure: process.env.ROLLBACK_ON_FAILURE !== 'false',
    healthCheckTimeout: parseInt(process.env.HEALTH_CHECK_TIMEOUT || '300'),
    maxReplicas: parseInt(process.env.MAX_REPLICAS || '10'),
    minReplicas: parseInt(process.env.MIN_REPLICAS || '2')
  };

  const deploymentManager = new DeploymentManager(config);
  const result = await deploymentManager.deploy();

  process.exit(result.success ? 0 : 1);
}

if (require.main === module) {
  main().catch(console.error);
}

export { DeploymentManager, DeploymentConfig, DeploymentResult };