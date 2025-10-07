#!/usr/bin/env ts-node

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

interface SecurityIssue {
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  description: string;
  file?: string;
  line?: number;
  recommendation: string;
}

class SecurityAuditor {
  private issues: SecurityIssue[] = [];
  private projectRoot: string;

  constructor(projectRoot: string = process.cwd()) {
    this.projectRoot = projectRoot;
  }

  async runAudit(): Promise<void> {
    console.log('🔍 Starting comprehensive security audit...\n');

    await this.checkDependencyVulnerabilities();
    await this.checkEnvironmentVariables();
    await this.checkFilePermissions();
    await this.checkCodePatterns();
    await this.checkDockerSecurity();
    await this.checkDatabaseSecurity();
    await this.checkAPIEndpoints();
    await this.checkAuthenticationSecurity();

    this.generateReport();
  }

  private async checkDependencyVulnerabilities(): Promise<void> {
    console.log('📦 Checking dependency vulnerabilities...');
    
    try {
      const auditResult = execSync('npm audit --json', { 
        cwd: this.projectRoot,
        encoding: 'utf8'
      });
      
      const audit = JSON.parse(auditResult);
      
      if (audit.vulnerabilities) {
        Object.entries(audit.vulnerabilities).forEach(([pkg, vuln]: [string, any]) => {
          this.issues.push({
            severity: this.mapNpmSeverity(vuln.severity),
            category: 'Dependencies',
            description: `Vulnerable dependency: ${pkg} - ${vuln.title}`,
            recommendation: `Update ${pkg} to version ${vuln.fixAvailable?.version || 'latest'}`
          });
        });
      }
    } catch (error) {
      console.log('⚠️  Could not run npm audit');
    }
  }

  private async checkEnvironmentVariables(): Promise<void> {
    console.log('🔐 Checking environment variable security...');
    
    const envFiles = ['.env', '.env.local', '.env.production', '.env.development'];
    
    for (const envFile of envFiles) {
      const envPath = path.join(this.projectRoot, envFile);
      
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        const lines = content.split('\n');
        
        lines.forEach((line, index) => {
          // Check for hardcoded secrets
          if (this.containsHardcodedSecret(line)) {
            this.issues.push({
              severity: 'critical',
              category: 'Environment',
              description: 'Potential hardcoded secret in environment file',
              file: envFile,
              line: index + 1,
              recommendation: 'Use secure secret management instead of hardcoded values'
            });
          }
          
          // Check for weak secrets
          if (this.isWeakSecret(line)) {
            this.issues.push({
              severity: 'high',
              category: 'Environment',
              description: 'Weak secret detected',
              file: envFile,
              line: index + 1,
              recommendation: 'Use strong, randomly generated secrets'
            });
          }
        });
      }
    }
  }

  private async checkFilePermissions(): Promise<void> {
    console.log('📁 Checking file permissions...');
    
    const sensitiveFiles = [
      '.env',
      '.env.local',
      'prisma/schema.prisma',
      'package.json',
      'next.config.mjs'
    ];
    
    for (const file of sensitiveFiles) {
      const filePath = path.join(this.projectRoot, file);
      
      if (fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        const mode = stats.mode & parseInt('777', 8);
        
        if (mode & parseInt('044', 8)) { // World readable
          this.issues.push({
            severity: 'medium',
            category: 'File Permissions',
            description: `Sensitive file ${file} is world-readable`,
            file,
            recommendation: 'Restrict file permissions to owner only'
          });
        }
      }
    }
  }

  private async checkCodePatterns(): Promise<void> {
    console.log('💻 Checking code patterns...');
    
    const codeFiles = this.getCodeFiles();
    
    for (const file of codeFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');
      
      lines.forEach((line, index) => {
        // Check for SQL injection patterns
        if (this.hasSQLInjectionRisk(line)) {
          this.issues.push({
            severity: 'high',
            category: 'Code Security',
            description: 'Potential SQL injection vulnerability',
            file: path.relative(this.projectRoot, file),
            line: index + 1,
            recommendation: 'Use parameterized queries or ORM methods'
          });
        }
        
        // Check for XSS vulnerabilities
        if (this.hasXSSRisk(line)) {
          this.issues.push({
            severity: 'high',
            category: 'Code Security',
            description: 'Potential XSS vulnerability',
            file: path.relative(this.projectRoot, file),
            line: index + 1,
            recommendation: 'Sanitize user input and use proper escaping'
          });
        }
        
        // Check for hardcoded credentials
        if (this.hasHardcodedCredentials(line)) {
          this.issues.push({
            severity: 'critical',
            category: 'Code Security',
            description: 'Hardcoded credentials detected',
            file: path.relative(this.projectRoot, file),
            line: index + 1,
            recommendation: 'Move credentials to environment variables'
          });
        }
      });
    }
  }

  private async checkDockerSecurity(): Promise<void> {
    console.log('🐳 Checking Docker security...');
    
    const dockerfilePath = path.join(this.projectRoot, 'Dockerfile');
    
    if (fs.existsSync(dockerfilePath)) {
      const content = fs.readFileSync(dockerfilePath, 'utf8');
      const lines = content.split('\n');
      
      lines.forEach((line, index) => {
        // Check for running as root
        if (line.includes('USER root')) {
          this.issues.push({
            severity: 'high',
            category: 'Docker Security',
            description: 'Container running as root user',
            file: 'Dockerfile',
            line: index + 1,
            recommendation: 'Use non-root user for container execution'
          });
        }
        
        // Check for --privileged flag
        if (line.includes('--privileged')) {
          this.issues.push({
            severity: 'critical',
            category: 'Docker Security',
            description: 'Privileged container detected',
            file: 'Dockerfile',
            line: index + 1,
            recommendation: 'Avoid using privileged containers'
          });
        }
      });
    }
  }

  private async checkDatabaseSecurity(): Promise<void> {
    console.log('🗄️ Checking database security...');
    
    const schemaPath = path.join(this.projectRoot, 'prisma/schema.prisma');
    
    if (fs.existsSync(schemaPath)) {
      const content = fs.readFileSync(schemaPath, 'utf8');
      
      // Check for missing indexes on sensitive fields
      if (!content.includes('@@index([email])')) {
        this.issues.push({
          severity: 'medium',
          category: 'Database Security',
          description: 'Missing index on email field',
          file: 'prisma/schema.prisma',
          recommendation: 'Add index on email field for better performance and security'
        });
      }
      
      // Check for missing unique constraints
      if (!content.includes('@unique') && content.includes('email')) {
        this.issues.push({
          severity: 'high',
          category: 'Database Security',
          description: 'Email field should have unique constraint',
          file: 'prisma/schema.prisma',
          recommendation: 'Add @unique constraint to email field'
        });
      }
    }
  }

  private async checkAPIEndpoints(): Promise<void> {
    console.log('🌐 Checking API endpoint security...');
    
    const apiDir = path.join(this.projectRoot, 'app/api');
    
    if (fs.existsSync(apiDir)) {
      const apiFiles = this.getFilesRecursively(apiDir, ['.ts', '.js']);
      
      for (const file of apiFiles) {
        const content = fs.readFileSync(file, 'utf8');
        
        // Check for missing authentication
        if (!content.includes('getServerSession') && !content.includes('auth')) {
          this.issues.push({
            severity: 'high',
            category: 'API Security',
            description: 'API endpoint missing authentication check',
            file: path.relative(this.projectRoot, file),
            recommendation: 'Add authentication middleware to protect API endpoints'
          });
        }
        
        // Check for missing rate limiting
        if (!content.includes('rateLimit') && !content.includes('slowDown')) {
          this.issues.push({
            severity: 'medium',
            category: 'API Security',
            description: 'API endpoint missing rate limiting',
            file: path.relative(this.projectRoot, file),
            recommendation: 'Implement rate limiting to prevent abuse'
          });
        }
      }
    }
  }

  private async checkAuthenticationSecurity(): Promise<void> {
    console.log('🔒 Checking authentication security...');
    
    const authConfigPath = path.join(this.projectRoot, 'lib/auth-config.ts');
    
    if (fs.existsSync(authConfigPath)) {
      const content = fs.readFileSync(authConfigPath, 'utf8');
      
      // Check for secure session configuration
      if (!content.includes('secure: true')) {
        this.issues.push({
          severity: 'high',
          category: 'Authentication',
          description: 'Session cookies not configured as secure',
          file: 'lib/auth-config.ts',
          recommendation: 'Set secure: true for session cookies in production'
        });
      }
      
      // Check for httpOnly cookies
      if (!content.includes('httpOnly: true')) {
        this.issues.push({
          severity: 'high',
          category: 'Authentication',
          description: 'Session cookies not configured as httpOnly',
          file: 'lib/auth-config.ts',
          recommendation: 'Set httpOnly: true for session cookies'
        });
      }
    }
  }

  private containsHardcodedSecret(line: string): boolean {
    const secretPatterns = [
      /password\s*=\s*["'][^"']{1,20}["']/i,
      /secret\s*=\s*["'][^"']{1,30}["']/i,
      /key\s*=\s*["'][^"']{1,50}["']/i
    ];
    
    return secretPatterns.some(pattern => pattern.test(line));
  }

  private isWeakSecret(line: string): boolean {
    const match = line.match(/=\s*["']([^"']+)["']/);
    if (match && match[1]) {
      const value = match[1];
      return value.length < 16 || /^(password|secret|key|123|admin)$/i.test(value);
    }
    return false;
  }

  private hasSQLInjectionRisk(line: string): boolean {
    return /\$\{.*\}/.test(line) && /SELECT|INSERT|UPDATE|DELETE/i.test(line);
  }

  private hasXSSRisk(line: string): boolean {
    return /dangerouslySetInnerHTML/.test(line) || /innerHTML\s*=/.test(line);
  }

  private hasHardcodedCredentials(line: string): boolean {
    const credentialPatterns = [
      /password\s*[:=]\s*["'][^"']+["']/i,
      /api[_-]?key\s*[:=]\s*["'][^"']+["']/i,
      /secret\s*[:=]\s*["'][^"']+["']/i
    ];
    
    return credentialPatterns.some(pattern => pattern.test(line));
  }

  private getCodeFiles(): string[] {
    const extensions = ['.ts', '.tsx', '.js', '.jsx'];
    const dirs = ['app', 'lib', 'components', 'pages'];
    
    let files: string[] = [];
    
    for (const dir of dirs) {
      const dirPath = path.join(this.projectRoot, dir);
      if (fs.existsSync(dirPath)) {
        files = files.concat(this.getFilesRecursively(dirPath, extensions));
      }
    }
    
    return files;
  }

  private getFilesRecursively(dir: string, extensions: string[]): string[] {
    let files: string[] = [];
    
    const items = fs.readdirSync(dir);
    
    for (const item of items) {
      const fullPath = path.join(dir, item);
      const stat = fs.statSync(fullPath);
      
      if (stat.isDirectory()) {
        files = files.concat(this.getFilesRecursively(fullPath, extensions));
      } else if (extensions.some(ext => item.endsWith(ext))) {
        files.push(fullPath);
      }
    }
    
    return files;
  }

  private mapNpmSeverity(severity: string): 'critical' | 'high' | 'medium' | 'low' {
    switch (severity.toLowerCase()) {
      case 'critical': return 'critical';
      case 'high': return 'high';
      case 'moderate': return 'medium';
      case 'low': return 'low';
      default: return 'medium';
    }
  }

  private generateReport(): void {
    console.log('\n📊 Security Audit Report');
    console.log('========================\n');
    
    const severityCounts = {
      critical: this.issues.filter(i => i.severity === 'critical').length,
      high: this.issues.filter(i => i.severity === 'high').length,
      medium: this.issues.filter(i => i.severity === 'medium').length,
      low: this.issues.filter(i => i.severity === 'low').length
    };
    
    console.log(`Total Issues Found: ${this.issues.length}`);
    console.log(`🔴 Critical: ${severityCounts.critical}`);
    console.log(`🟠 High: ${severityCounts.high}`);
    console.log(`🟡 Medium: ${severityCounts.medium}`);
    console.log(`🟢 Low: ${severityCounts.low}\n`);
    
    // Group issues by severity
    const groupedIssues = {
      critical: this.issues.filter(i => i.severity === 'critical'),
      high: this.issues.filter(i => i.severity === 'high'),
      medium: this.issues.filter(i => i.severity === 'medium'),
      low: this.issues.filter(i => i.severity === 'low')
    };
    
    for (const [severity, issues] of Object.entries(groupedIssues)) {
      if (issues.length > 0) {
        console.log(`\n${severity.toUpperCase()} SEVERITY ISSUES:`);
        console.log('='.repeat(30));
        
        issues.forEach((issue, index) => {
          console.log(`\n${index + 1}. ${issue.description}`);
          console.log(`   Category: ${issue.category}`);
          if (issue.file) {
            console.log(`   File: ${issue.file}${issue.line ? `:${issue.line}` : ''}`);
          }
          console.log(`   Recommendation: ${issue.recommendation}`);
        });
      }
    }
    
    // Generate JSON report
    const reportPath = path.join(this.projectRoot, 'security-audit-report.json');
    fs.writeFileSync(reportPath, JSON.stringify({
      timestamp: new Date().toISOString(),
      summary: severityCounts,
      issues: this.issues
    }, null, 2));
    
    console.log(`\n📄 Detailed report saved to: ${reportPath}`);
    
    if (severityCounts.critical > 0 || severityCounts.high > 0) {
      console.log('\n⚠️  CRITICAL or HIGH severity issues found! Please address them immediately.');
      process.exit(1);
    } else {
      console.log('\n✅ No critical or high severity issues found.');
    }
  }
}

// Run the audit
if (require.main === module) {
  const auditor = new SecurityAuditor();
  auditor.runAudit().catch(console.error);
}

export default SecurityAuditor;