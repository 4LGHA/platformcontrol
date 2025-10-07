import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth-config';
import crypto from 'crypto';
import { headers } from 'next/headers';

// Rate limiting store (in production, use Redis)
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

export interface SecurityConfig {
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  csrf: {
    enabled: boolean;
    secret: string;
  };
  cors: {
    origins: string[];
    methods: string[];
  };
}

export const defaultSecurityConfig: SecurityConfig = {
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 100
  },
  csrf: {
    enabled: true,
    secret: process.env.CSRF_SECRET || 'default-csrf-secret'
  },
  cors: {
    origins: [
      'http://localhost:3000',
      'https://yourdomain.com'
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']
  }
};

/**
 * Rate limiting middleware
 */
export function rateLimit(config: SecurityConfig['rateLimit'] = defaultSecurityConfig.rateLimit) {
  return (req: NextRequest) => {
    const ip = getClientIP(req);
    const key = `rate_limit:${ip}`;
    const now = Date.now();
    
    const record = rateLimitStore.get(key);
    
    if (!record || now > record.resetTime) {
      rateLimitStore.set(key, {
        count: 1,
        resetTime: now + config.windowMs
      });
      return null; // Allow request
    }
    
    if (record.count >= config.maxRequests) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { 
          status: 429,
          headers: {
            'Retry-After': Math.ceil((record.resetTime - now) / 1000).toString()
          }
        }
      );
    }
    
    record.count++;
    return null; // Allow request
  };
}

/**
 * Authentication middleware
 */
export async function requireAuth(req: NextRequest) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }
  
  return null; // Allow request
}

/**
 * Role-based authorization middleware
 */
export async function requireRole(roles: string[]) {
  return async (req: NextRequest) => {
    const session = await getServerSession(authOptions);
    
    if (!session) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }
    
    if (!roles.includes(session.user.role)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      );
    }
    
    return null; // Allow request
  };
}

/**
 * CSRF protection middleware
 */
export function csrfProtection(config: SecurityConfig['csrf'] = defaultSecurityConfig.csrf) {
  return async (req: NextRequest) => {
    if (!config.enabled) return null;
    
    const method = req.method;
    
    // Skip CSRF for safe methods
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return null;
    }
    
    const token = req.headers.get('x-csrf-token');
    const sessionToken = req.cookies.get('csrf-token')?.value;
    
    if (!token || !sessionToken || !verifyCSRFToken(token, sessionToken, config.secret)) {
      return NextResponse.json(
        { error: 'Invalid CSRF token' },
        { status: 403 }
      );
    }
    
    return null; // Allow request
  };
}

/**
 * CORS middleware
 */
export function corsMiddleware(config: SecurityConfig['cors'] = defaultSecurityConfig.cors) {
  return (req: NextRequest) => {
    const origin = req.headers.get('origin');
    const method = req.method;
    
    // Check if origin is allowed
    if (origin && !config.origins.includes(origin)) {
      return NextResponse.json(
        { error: 'CORS policy violation' },
        { status: 403 }
      );
    }
    
    // Check if method is allowed
    if (!config.methods.includes(method)) {
      return NextResponse.json(
        { error: 'Method not allowed' },
        { status: 405 }
      );
    }
    
    return null; // Allow request
  };
}

/**
 * Input validation and sanitization
 */
export class InputValidator {
  static sanitizeString(input: string): string {
    return input
      .replace(/[<>]/g, '') // Remove potential XSS characters
      .trim()
      .substring(0, 1000); // Limit length
  }
  
  static validateEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 254;
  }
  
  static validatePassword(password: string): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    
    if (password.length < 8) {
      errors.push('Password must be at least 8 characters long');
    }
    
    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    
    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    
    if (!/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }
    
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      errors.push('Password must contain at least one special character');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }
  
  static sanitizeObject(obj: any): any {
    if (typeof obj === 'string') {
      return this.sanitizeString(obj);
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }
    
    if (obj && typeof obj === 'object') {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(obj)) {
        sanitized[key] = this.sanitizeObject(value);
      }
      return sanitized;
    }
    
    return obj;
  }
}

/**
 * Security headers middleware
 */
export function securityHeaders() {
  return (req: NextRequest) => {
    const response = NextResponse.next();
    
    // Security headers
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    
    // Content Security Policy
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "connect-src 'self' https://api.stripe.com",
      "frame-src https://js.stripe.com"
    ].join('; ');
    
    response.headers.set('Content-Security-Policy', csp);
    
    // HSTS (only in production with HTTPS)
    if (process.env.NODE_ENV === 'production') {
      response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    
    return response;
  };
}

/**
 * Audit logging
 */
export class SecurityAuditLogger {
  static async logSecurityEvent(event: {
    type: 'auth_failure' | 'rate_limit' | 'csrf_violation' | 'unauthorized_access' | 'suspicious_activity';
    userId?: string;
    ip: string;
    userAgent: string;
    details: any;
  }) {
    const logEntry = {
      timestamp: new Date().toISOString(),
      ...event
    };
    
    // In production, send to logging service (e.g., Sentry, CloudWatch)
    console.warn('Security Event:', JSON.stringify(logEntry));
    
    // Store in database for analysis
    // await prisma.securityLog.create({ data: logEntry });
  }
}

/**
 * Utility functions
 */
export function getClientIP(req: NextRequest): string {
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

export function generateCSRFToken(secret: string): string {
  const timestamp = Date.now().toString();
  const randomBytes = crypto.randomBytes(16).toString('hex');
  const token = `${timestamp}.${randomBytes}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(token)
    .digest('hex');
  
  return `${token}.${signature}`;
}

export function verifyCSRFToken(token: string, sessionToken: string, secret: string): boolean {
  try {
    const [timestamp, randomBytes, signature] = token.split('.');
    const expectedToken = `${timestamp}.${randomBytes}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(expectedToken)
      .digest('hex');
    
    // Verify signature
    if (signature !== expectedSignature) {
      return false;
    }
    
    // Verify token matches session
    if (token !== sessionToken) {
      return false;
    }
    
    // Verify token is not expired (1 hour)
    const tokenTime = parseInt(timestamp);
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;
    
    return (now - tokenTime) < oneHour;
  } catch {
    return false;
  }
}

/**
 * Compose multiple middleware functions
 */
export function composeMiddleware(...middlewares: Array<(req: NextRequest) => Promise<NextResponse | null> | NextResponse | null>) {
  return async (req: NextRequest) => {
    for (const middleware of middlewares) {
      const result = await middleware(req);
      if (result) {
        return result; // Stop execution if middleware returns a response
      }
    }
    return null; // All middleware passed
  };
}

/**
 * API route wrapper with security middleware
 */
export function withSecurity(
  handler: (req: NextRequest) => Promise<NextResponse>,
  config: Partial<SecurityConfig> = {}
) {
  const securityConfig = { ...defaultSecurityConfig, ...config };
  
  return async (req: NextRequest) => {
    const middleware = composeMiddleware(
      securityHeaders(),
      corsMiddleware(securityConfig.cors),
      rateLimit(securityConfig.rateLimit),
      csrfProtection(securityConfig.csrf)
    );
    
    const securityResult = await middleware(req);
    if (securityResult) {
      return securityResult;
    }
    
    try {
      return await handler(req);
    } catch (error) {
      console.error('API Error:', error);
      
      // Log security event for unexpected errors
      await SecurityAuditLogger.logSecurityEvent({
        type: 'suspicious_activity',
        ip: getClientIP(req),
        userAgent: req.headers.get('user-agent') || 'unknown',
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      });
      
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      );
    }
  };
}