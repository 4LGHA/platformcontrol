import { NextApiRequest, NextApiResponse } from 'next';
import { Logger, ErrorTracker } from './monitoring';
import { Prisma } from '@prisma/client';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  details?: any;
}

export class AppError extends Error implements ApiError {
  public statusCode: number;
  public code: string;
  public details?: any;
  public isOperational: boolean;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    details?: any,
    isOperational: boolean = true
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Predefined error classes
export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string = 'Insufficient permissions') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 409, 'CONFLICT', details);
  }
}

export class RateLimitError extends AppError {
  constructor(message: string = 'Too many requests') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
  }
}

export class ExternalServiceError extends AppError {
  constructor(service: string, message?: string) {
    super(
      message || `External service ${service} is unavailable`,
      502,
      'EXTERNAL_SERVICE_ERROR',
      { service }
    );
  }
}

// Error handler for API routes
export function withErrorHandler(
  handler: (req: NextApiRequest, res: NextApiResponse) => Promise<void>
) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    try {
      await handler(req, res);
    } catch (error) {
      handleApiError(error, req, res);
    }
  };
}

// Main error handling function
export function handleApiError(
  error: unknown,
  req: NextApiRequest,
  res: NextApiResponse
): void {
  const requestId = req.headers['x-request-id'] as string;
  
  // Convert unknown error to ApiError
  const apiError = normalizeError(error);
  
  // Log error with context
  Logger.error('API Error', apiError, {
    requestId,
    method: req.method,
    url: req.url,
    userAgent: req.headers['user-agent'],
    ip: getClientIP(req),
    body: req.method !== 'GET' ? req.body : undefined
  });

  // Track error in monitoring system
  if (!apiError.isOperational) {
    ErrorTracker.captureException(apiError, {
      requestId,
      method: req.method,
      url: req.url
    });
  }

  // Prepare error response
  const errorResponse = {
    error: {
      message: apiError.message,
      code: apiError.code,
      ...(process.env.NODE_ENV === 'development' && {
        stack: apiError.stack,
        details: apiError.details
      }),
      ...(requestId && { requestId })
    }
  };

  // Send error response
  res.status(apiError.statusCode).json(errorResponse);
}

// Normalize different types of errors
function normalizeError(error: unknown): AppError {
  // Already an AppError
  if (error instanceof AppError) {
    return error;
  }

  // Prisma errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return handlePrismaError(error);
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return new ValidationError('Invalid data provided', {
      prismaError: error.message
    });
  }

  // Standard Error
  if (error instanceof Error) {
    // Check for specific error patterns
    if (error.message.includes('ECONNREFUSED')) {
      return new ExternalServiceError('Database', 'Database connection failed');
    }

    if (error.message.includes('timeout')) {
      return new AppError('Request timeout', 408, 'TIMEOUT');
    }

    // Generic error
    return new AppError(
      error.message,
      500,
      'INTERNAL_ERROR',
      undefined,
      false // Not operational
    );
  }

  // Unknown error type
  return new AppError(
    'An unexpected error occurred',
    500,
    'UNKNOWN_ERROR',
    { originalError: String(error) },
    false
  );
}

// Handle Prisma-specific errors
function handlePrismaError(error: Prisma.PrismaClientKnownRequestError): AppError {
  switch (error.code) {
    case 'P2002':
      // Unique constraint violation
      const target = error.meta?.target as string[] | undefined;
      const field = target?.[0] || 'field';
      return new ConflictError(`${field} already exists`, {
        field,
        prismaCode: error.code
      });

    case 'P2025':
      // Record not found
      return new NotFoundError('Record');

    case 'P2003':
      // Foreign key constraint violation
      return new ValidationError('Invalid reference to related record', {
        prismaCode: error.code
      });

    case 'P2014':
      // Required relation violation
      return new ValidationError('Required relation missing', {
        prismaCode: error.code
      });

    default:
      return new AppError(
        'Database operation failed',
        500,
        'DATABASE_ERROR',
        { prismaCode: error.code },
        false
      );
  }
}

// Utility function to get client IP
function getClientIP(req: NextApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'] as string;
  const realIP = req.headers['x-real-ip'] as string;
  
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  
  if (realIP) {
    return realIP;
  }
  
  return req.socket.remoteAddress || 'unknown';
}

// Global error handler for uncaught exceptions
export function setupGlobalErrorHandlers(): void {
  process.on('uncaughtException', (error: Error) => {
    Logger.error('Uncaught Exception', error);
    ErrorTracker.captureException(error);
    
    // Graceful shutdown
    process.exit(1);
  });

  process.on('unhandledRejection', (reason: unknown, promise: Promise<any>) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    
    Logger.error('Unhandled Rejection', error, { promise });
    ErrorTracker.captureException(error);
  });
}

// Error boundary for React components (to be used in _app.tsx)
export class ErrorBoundary extends Error {
  constructor(
    public componentStack: string,
    public errorBoundary: string
  ) {
    super('React Error Boundary');
    this.name = 'ErrorBoundary';
  }
}

export function handleClientError(
  error: Error,
  errorInfo: { componentStack: string }
): void {
  Logger.error('Client Error', error, errorInfo);
  ErrorTracker.captureException(error, errorInfo);
}

// Export all error classes and utilities
export {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ExternalServiceError,
  withErrorHandler,
  handleApiError,
  setupGlobalErrorHandlers,
  handleClientError
};