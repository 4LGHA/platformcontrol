import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { RequestTracker, Logger, ErrorTracker } from '@/lib/monitoring';
import { rateLimiter, securityHeaders, corsHandler } from '@/lib/security';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  
  // Skip middleware for static files and internal Next.js routes
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/_next/') ||
    pathname.includes('.') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  try {
    // Start request tracking
    const tracker = RequestTracker.track(request);
    
    // Apply CORS for API routes
    if (pathname.startsWith('/api/')) {
      const corsResponse = await corsHandler(request);
      if (corsResponse) {
        tracker.finish(corsResponse.status);
        return corsResponse;
      }
    }

    // Apply rate limiting
    const rateLimitResult = await rateLimiter(request);
    if (!rateLimitResult.success) {
      const response = NextResponse.json(
        { error: 'Too many requests' },
        { status: 429 }
      );
      
      tracker.finish(429);
      return response;
    }

    // Create response
    const response = NextResponse.next();

    // Apply security headers
    securityHeaders(response);

    // Add monitoring headers
    response.headers.set('x-request-id', request.headers.get('x-request-id') || '');
    response.headers.set('x-response-time', Date.now().toString());

    // Log successful request
    tracker.finish(response.status);

    return response;
  } catch (error) {
    // Log error
    Logger.error('Middleware error', error as Error, {
      pathname,
      method: request.method,
      userAgent: request.headers.get('user-agent')
    });

    ErrorTracker.captureException(error as Error, {
      middleware: true,
      pathname,
      method: request.method
    });

    // Return error response
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder files
     */
    '/((?!_next/static|_next/image|favicon.ico|public/).*)',
  ],
};