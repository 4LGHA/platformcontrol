#!/usr/bin/env ts-node

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { createGzip, createGunzip } from 'zlib';
import { pipeline } from 'stream/promises';

interface BackupConfig {
  databaseUrl: string;
  backupDirectory: string;
  retentionDays: number;
  compressionEnabled: boolean;
  encryptionEnabled: boolean;
  encryptionKey?: string;
  s3Config?: {
    bucket: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
  };
  includeUploads: boolean;
  includeConfig: boolean;
}

interface BackupMetadata {
  id: string;
  timestamp: string;
  type: 'full' | 'incremental' | 'differential';
  size: number;
  compressed: boolean;
  encrypted: boolean;
  checksum: string;
  tables: string[];
  files?: string[];
  version: string;
}

interface RestoreOptions {
  backupId: string;
  targetDatabase?: string;
  restoreUploads: boolean;
  restoreConfig: boolean;
  dryRun: boolean;
}

class BackupManager {
  private config: BackupConfig;
  private backupId: string;

  constructor(config: BackupConfig) {
    this.config = config;
    this.backupId = this.generateBackupId();
    this.ensureDirectories();
  }

  private generateBackupId(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const hash = crypto.randomBytes(4).toString('hex');
    return `backup-${timestamp}-${hash}`;
  }

  private ensureDirectories(): void {
    const dirs = [
      this.config.backupDirectory,
      path.join(this.config.backupDirectory, 'database'),
      path.join(this.config.backupDirectory, 'uploads'),
      path.join(this.config.backupDirectory, 'config'),
      path.join(this.config.backupDirectory, 'metadata')
    ];

    dirs.forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  private log(message: string, level: 'info' | 'warn' | 'error' = 'info'): void {
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [${level.toUpperCase()}] [${this.backupId}]`;
    console.log(`${prefix} ${message}`);
  }

  private async executeCommand(command: string, description: string): Promise<string> {
    this.log(`Executing: ${description}`);
    try {
      const output = execSync(command, { 
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 1800000 // 30 minutes timeout
      });
      this.log(`✅ ${description} completed successfully`);
      return output;
    } catch (error: any) {
      this.log(`❌ ${description} failed: ${error.message}`, 'error');
      throw error;
    }
  }

  private calculateChecksum(filePath: string): string {
    const hash = crypto.createHash('sha256');
    const data = fs.readFileSync(filePath);
    hash.update(data);
    return hash.digest('hex');
  }

  private async compressFile(inputPath: string, outputPath: string): Promise<void> {
    if (!this.config.compressionEnabled) {
      fs.copyFileSync(inputPath, outputPath);
      return;
    }

    const input = createReadStream(inputPath);
    const output = createWriteStream(outputPath);
    const gzip = createGzip({ level: 9 });

    await pipeline(input, gzip, output);
  }

  private async decompressFile(inputPath: string, outputPath: string): Promise<void> {
    const isCompressed = inputPath.endsWith('.gz');
    
    if (!isCompressed) {
      fs.copyFileSync(inputPath, outputPath);
      return;
    }

    const input = createReadStream(inputPath);
    const output = createWriteStream(outputPath);
    const gunzip = createGunzip();

    await pipeline(input, gunzip, output);
  }

  private encryptFile(inputPath: string, outputPath: string): void {
    if (!this.config.encryptionEnabled || !this.config.encryptionKey) {
      fs.copyFileSync(inputPath, outputPath);
      return;
    }

    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(this.config.encryptionKey, 'salt', 32);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipher(algorithm, key);

    const input = fs.readFileSync(inputPath);
    const encrypted = Buffer.concat([cipher.update(input), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const result = Buffer.concat([iv, authTag, encrypted]);
    fs.writeFileSync(outputPath, result);
  }

  private decryptFile(inputPath: string, outputPath: string): void {
    if (!this.config.encryptionEnabled || !this.config.encryptionKey) {
      fs.copyFileSync(inputPath, outputPath);
      return;
    }

    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(this.config.encryptionKey, 'salt', 32);
    
    const data = fs.readFileSync(inputPath);
    const iv = data.slice(0, 16);
    const authTag = data.slice(16, 32);
    const encrypted = data.slice(32);

    const decipher = crypto.createDecipher(algorithm, key);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    fs.writeFileSync(outputPath, decrypted);
  }

  private async backupDatabase(): Promise<{ path: string; tables: string[] }> {
    this.log('💾 Starting database backup...');

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(
      this.config.backupDirectory,
      'database',
      `${this.backupId}-database.sql`
    );

    // Get list of tables
    const tablesOutput = await this.executeCommand(
      `psql "${this.config.databaseUrl}" -t -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public';"`,
      'Get database tables'
    );
    
    const tables = tablesOutput
      .split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('('));

    // Create database dump
    await this.executeCommand(
      `pg_dump "${this.config.databaseUrl}" --no-owner --no-privileges --clean --if-exists > "${backupPath}"`,
      'Database dump'
    );

    // Compress if enabled
    if (this.config.compressionEnabled) {
      const compressedPath = `${backupPath}.gz`;
      await this.compressFile(backupPath, compressedPath);
      fs.unlinkSync(backupPath);
      return { path: compressedPath, tables };
    }

    return { path: backupPath, tables };
  }

  private async backupUploads(): Promise<string[]> {
    if (!this.config.includeUploads) {
      this.log('⏭️ Upload backup disabled, skipping...');
      return [];
    }

    this.log('📁 Starting uploads backup...');

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      this.log('⚠️ Uploads directory not found, skipping...', 'warn');
      return [];
    }

    const backupPath = path.join(
      this.config.backupDirectory,
      'uploads',
      `${this.backupId}-uploads.tar.gz`
    );

    // Create tar archive of uploads
    await this.executeCommand(
      `tar -czf "${backupPath}" -C "${uploadsDir}" .`,
      'Uploads archive'
    );

    // Get list of files
    const files = this.getAllFiles(uploadsDir);
    
    return files;
  }

  private getAllFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
    const files = fs.readdirSync(dirPath);

    files.forEach(file => {
      const fullPath = path.join(dirPath, file);
      if (fs.statSync(fullPath).isDirectory()) {
        arrayOfFiles = this.getAllFiles(fullPath, arrayOfFiles);
      } else {
        arrayOfFiles.push(fullPath);
      }
    });

    return arrayOfFiles;
  }

  private async backupConfig(): Promise<void> {
    if (!this.config.includeConfig) {
      this.log('⏭️ Config backup disabled, skipping...');
      return;
    }

    this.log('⚙️ Starting configuration backup...');

    const configFiles = [
      '.env.local',
      '.env.production',
      'next.config.js',
      'package.json',
      'package-lock.json',
      'prisma/schema.prisma',
      'docker-compose.yml',
      'docker-compose.production.yml',
      'nginx/nginx.conf'
    ];

    const backupPath = path.join(
      this.config.backupDirectory,
      'config',
      `${this.backupId}-config.tar.gz`
    );

    // Create list of existing config files
    const existingFiles = configFiles.filter(file => 
      fs.existsSync(path.join(process.cwd(), file))
    );

    if (existingFiles.length === 0) {
      this.log('⚠️ No configuration files found, skipping...', 'warn');
      return;
    }

    // Create tar archive of config files
    const fileList = existingFiles.join(' ');
    await this.executeCommand(
      `tar -czf "${backupPath}" ${fileList}`,
      'Configuration archive'
    );
  }

  private async uploadToS3(filePath: string): Promise<void> {
    if (!this.config.s3Config) {
      this.log('⏭️ S3 upload disabled, skipping...');
      return;
    }

    this.log('☁️ Uploading backup to S3...');

    const fileName = path.basename(filePath);
    const s3Key = `backups/${new Date().getFullYear()}/${new Date().getMonth() + 1}/${fileName}`;

    // This would require AWS SDK implementation
    // For now, just log the intended action
    this.log(`📤 Would upload ${fileName} to s3://${this.config.s3Config.bucket}/${s3Key}`);
  }

  private async cleanupOldBackups(): Promise<void> {
    this.log('🧹 Cleaning up old backups...');

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.retentionDays);

    const metadataDir = path.join(this.config.backupDirectory, 'metadata');
    const metadataFiles = fs.readdirSync(metadataDir);

    for (const file of metadataFiles) {
      if (!file.endsWith('.json')) continue;

      const filePath = path.join(metadataDir, file);
      const metadata: BackupMetadata = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const backupDate = new Date(metadata.timestamp);

      if (backupDate < cutoffDate) {
        this.log(`🗑️ Removing old backup: ${metadata.id}`);
        
        // Remove backup files
        const backupDirs = ['database', 'uploads', 'config'];
        backupDirs.forEach(dir => {
          const dirPath = path.join(this.config.backupDirectory, dir);
          const files = fs.readdirSync(dirPath);
          files.forEach(f => {
            if (f.includes(metadata.id)) {
              fs.unlinkSync(path.join(dirPath, f));
            }
          });
        });

        // Remove metadata file
        fs.unlinkSync(filePath);
      }
    }
  }

  async createBackup(type: 'full' | 'incremental' | 'differential' = 'full'): Promise<BackupMetadata> {
    const startTime = Date.now();
    this.log(`🚀 Starting ${type} backup: ${this.backupId}`);

    try {
      // Create database backup
      const { path: dbPath, tables } = await this.backupDatabase();
      
      // Create uploads backup
      const files = await this.backupUploads();
      
      // Create config backup
      await this.backupConfig();

      // Calculate total size
      const dbSize = fs.statSync(dbPath).size;
      const uploadsPath = path.join(this.config.backupDirectory, 'uploads', `${this.backupId}-uploads.tar.gz`);
      const uploadsSize = fs.existsSync(uploadsPath) ? fs.statSync(uploadsPath).size : 0;
      const configPath = path.join(this.config.backupDirectory, 'config', `${this.backupId}-config.tar.gz`);
      const configSize = fs.existsSync(configPath) ? fs.statSync(configPath).size : 0;
      
      const totalSize = dbSize + uploadsSize + configSize;

      // Create metadata
      const metadata: BackupMetadata = {
        id: this.backupId,
        timestamp: new Date().toISOString(),
        type,
        size: totalSize,
        compressed: this.config.compressionEnabled,
        encrypted: this.config.encryptionEnabled,
        checksum: this.calculateChecksum(dbPath),
        tables,
        files: files.length > 0 ? files : undefined,
        version: process.env.npm_package_version || '1.0.0'
      };

      // Save metadata
      const metadataPath = path.join(
        this.config.backupDirectory,
        'metadata',
        `${this.backupId}.json`
      );
      fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));

      // Upload to S3 if configured
      await this.uploadToS3(dbPath);

      // Cleanup old backups
      await this.cleanupOldBackups();

      const duration = Date.now() - startTime;
      this.log(`✅ Backup completed successfully in ${Math.round(duration / 1000)}s`);
      this.log(`📊 Backup size: ${Math.round(totalSize / 1024 / 1024)}MB`);

      return metadata;

    } catch (error: any) {
      this.log(`❌ Backup failed: ${error.message}`, 'error');
      throw error;
    }
  }

  async listBackups(): Promise<BackupMetadata[]> {
    const metadataDir = path.join(this.config.backupDirectory, 'metadata');
    
    if (!fs.existsSync(metadataDir)) {
      return [];
    }

    const files = fs.readdirSync(metadataDir);
    const backups: BackupMetadata[] = [];

    for (const file of files) {
      if (file.endsWith('.json')) {
        const filePath = path.join(metadataDir, file);
        const metadata: BackupMetadata = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        backups.push(metadata);
      }
    }

    return backups.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  async restoreBackup(options: RestoreOptions): Promise<void> {
    this.log(`🔄 Starting restore from backup: ${options.backupId}`);

    if (options.dryRun) {
      this.log('🧪 DRY RUN MODE - No actual changes will be made');
    }

    try {
      // Load backup metadata
      const metadataPath = path.join(
        this.config.backupDirectory,
        'metadata',
        `${options.backupId}.json`
      );

      if (!fs.existsSync(metadataPath)) {
        throw new Error(`Backup metadata not found: ${options.backupId}`);
      }

      const metadata: BackupMetadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      this.log(`📋 Restoring backup from ${metadata.timestamp}`);

      // Restore database
      await this.restoreDatabase(options.backupId, metadata, options.targetDatabase, options.dryRun);

      // Restore uploads if requested
      if (options.restoreUploads) {
        await this.restoreUploads(options.backupId, options.dryRun);
      }

      // Restore config if requested
      if (options.restoreConfig) {
        await this.restoreConfig(options.backupId, options.dryRun);
      }

      this.log('✅ Restore completed successfully');

    } catch (error: any) {
      this.log(`❌ Restore failed: ${error.message}`, 'error');
      throw error;
    }
  }

  private async restoreDatabase(backupId: string, metadata: BackupMetadata, targetDb?: string, dryRun: boolean = false): Promise<void> {
    this.log('💾 Restoring database...');

    const dbBackupPath = path.join(
      this.config.backupDirectory,
      'database',
      `${backupId}-database.sql${metadata.compressed ? '.gz' : ''}`
    );

    if (!fs.existsSync(dbBackupPath)) {
      throw new Error(`Database backup file not found: ${dbBackupPath}`);
    }

    // Decompress if needed
    const tempPath = path.join(this.config.backupDirectory, 'temp-restore.sql');
    await this.decompressFile(dbBackupPath, tempPath);

    if (!dryRun) {
      const databaseUrl = targetDb || this.config.databaseUrl;
      
      // Restore database
      await this.executeCommand(
        `psql "${databaseUrl}" < "${tempPath}"`,
        'Database restore'
      );
    } else {
      this.log('🧪 DRY RUN: Would restore database from backup');
    }

    // Cleanup temp file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }

  private async restoreUploads(backupId: string, dryRun: boolean = false): Promise<void> {
    this.log('📁 Restoring uploads...');

    const uploadsBackupPath = path.join(
      this.config.backupDirectory,
      'uploads',
      `${backupId}-uploads.tar.gz`
    );

    if (!fs.existsSync(uploadsBackupPath)) {
      this.log('⚠️ Uploads backup not found, skipping...', 'warn');
      return;
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');

    if (!dryRun) {
      // Ensure uploads directory exists
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }

      // Extract uploads
      await this.executeCommand(
        `tar -xzf "${uploadsBackupPath}" -C "${uploadsDir}"`,
        'Uploads restore'
      );
    } else {
      this.log('🧪 DRY RUN: Would restore uploads from backup');
    }
  }

  private async restoreConfig(backupId: string, dryRun: boolean = false): Promise<void> {
    this.log('⚙️ Restoring configuration...');

    const configBackupPath = path.join(
      this.config.backupDirectory,
      'config',
      `${backupId}-config.tar.gz`
    );

    if (!fs.existsSync(configBackupPath)) {
      this.log('⚠️ Configuration backup not found, skipping...', 'warn');
      return;
    }

    if (!dryRun) {
      // Extract config files
      await this.executeCommand(
        `tar -xzf "${configBackupPath}" -C "${process.cwd()}"`,
        'Configuration restore'
      );
    } else {
      this.log('🧪 DRY RUN: Would restore configuration from backup');
    }
  }
}

// CLI interface
async function main() {
  const command = process.argv[2];
  
  const config: BackupConfig = {
    databaseUrl: process.env.DATABASE_URL || '',
    backupDirectory: process.env.BACKUP_DIR || './backups',
    retentionDays: parseInt(process.env.BACKUP_RETENTION_DAYS || '30'),
    compressionEnabled: process.env.BACKUP_COMPRESSION !== 'false',
    encryptionEnabled: process.env.BACKUP_ENCRYPTION === 'true',
    encryptionKey: process.env.BACKUP_ENCRYPTION_KEY,
    includeUploads: process.env.BACKUP_INCLUDE_UPLOADS !== 'false',
    includeConfig: process.env.BACKUP_INCLUDE_CONFIG !== 'false',
    s3Config: process.env.AWS_S3_BUCKET ? {
      bucket: process.env.AWS_S3_BUCKET,
      region: process.env.AWS_REGION || 'us-east-1',
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
    } : undefined
  };

  const backupManager = new BackupManager(config);

  switch (command) {
    case 'create':
      const type = (process.argv[3] as 'full' | 'incremental' | 'differential') || 'full';
      const metadata = await backupManager.createBackup(type);
      console.log('Backup created:', metadata.id);
      break;

    case 'list':
      const backups = await backupManager.listBackups();
      console.table(backups.map(b => ({
        ID: b.id,
        Date: new Date(b.timestamp).toLocaleString(),
        Type: b.type,
        Size: `${Math.round(b.size / 1024 / 1024)}MB`,
        Tables: b.tables.length
      })));
      break;

    case 'restore':
      const backupId = process.argv[3];
      if (!backupId) {
        console.error('Please provide backup ID');
        process.exit(1);
      }
      
      const restoreOptions: RestoreOptions = {
        backupId,
        targetDatabase: process.argv[4],
        restoreUploads: process.argv.includes('--uploads'),
        restoreConfig: process.argv.includes('--config'),
        dryRun: process.argv.includes('--dry-run')
      };
      
      await backupManager.restoreBackup(restoreOptions);
      break;

    default:
      console.log('Usage:');
      console.log('  npm run backup create [full|incremental|differential]');
      console.log('  npm run backup list');
      console.log('  npm run backup restore <backup-id> [target-db] [--uploads] [--config] [--dry-run]');
      process.exit(1);
  }
}

if (require.main === module) {
  main().catch(console.error);
}

export { BackupManager, BackupConfig, BackupMetadata, RestoreOptions };