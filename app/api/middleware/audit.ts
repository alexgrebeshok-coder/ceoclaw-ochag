/**
 * Audit Middleware - Attaches audit context to API requests
 *
 * This middleware wraps API routes to automatically log:
 * - Authentication events (login, logout, session management)
 * - All sensitive operations
 * - Request/response status
 *
 * Usage:
 * ```typescript
 * import { withAudit } from '@/app/api/middleware/audit';
 *
 * export const POST = withAudit(async (req) => {
 *   const body = await req.json();
 *   // Handle request
 *   return NextResponse.json({ success: true });
 * });
 * ```
 */

import { NextRequest, NextResponse } from 'next/server';
import { AuditLogger } from '@/lib/audit';

export interface AuditContext {
  actorId: string;
  actorType: 'user' | 'agent' | 'system';
  actorEmail?: string;
  projectId?: string;
  workspaceId?: string;
}

/**
 * Wraps an API route handler with audit logging
 */
export function withAudit<T extends { req: NextRequest; context: AuditContext }>(
  handler: (req: NextRequest, context: AuditContext) => Promise<NextResponse>
) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const startTime = Date.now();
    // Get audit context from request (set by auth middleware).
    // Declared outside the try so the catch block can reference it.
    const auditContext = getAuditContextFromRequest(req);

    try {
      // Call the actual handler
      const response = await handler(req, auditContext);

      // Log successful response
      const duration = Date.now() - startTime;
      await AuditLogger.logSuccess({
        action: 'system:api_request',
        resourceType: auditContext.actorType,
        resourceId: auditContext.actorId,
        projectId: auditContext.projectId,
        workspaceId: auditContext.workspaceId || 'executive',
        resultJson: {
          responseStatus: response.status,
          responseTimeMs: duration,
          responseUrl: req.url,
        },
        metadata: {
          method: req.method,
          path: req.nextUrl.pathname,
          userAgent: req.headers.get('user-agent'),
        },
      });

      return response;
    } catch (error) {
      // Log failed request
      const duration = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await AuditLogger.logFailure({
        action: 'system:api_request',
        resourceType: auditContext?.actorType || 'system',
        resourceId: auditContext?.actorId || 'unknown',
        projectId: auditContext?.projectId,
        workspaceId: auditContext?.workspaceId || 'executive',
        errorMessage,
        resultJson: {
          durationMs: duration,
          url: req.url,
        },
      });

      // Re-throw the error to be handled by Next.js error handler
      throw error;
    }
  };
}

/**
 * Wraps an API route handler with audit logging for specific operations
 */
export function withAuditOperation<T extends { req: NextRequest; context: AuditContext; input: any }>(
  operationType: string,
  handler: (req: NextRequest, context: AuditContext, input: any) => Promise<NextResponse>
) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const startTime = Date.now();
    // Get audit context from request.
    // Declared outside the try so the catch block can reference it.
    const auditContext = getAuditContextFromRequest(req);

    try {
      // Parse request body
      const input = await req.json();

      // Call the actual handler
      const response = await handler(req, auditContext, input);

      // Log successful operation
      const duration = Date.now() - startTime;
      await AuditLogger.logSuccess({
        action: operationType,
        resourceType: operationType.split(':')[0],
        resourceId: auditContext.projectId,
        projectId: auditContext.projectId,
        workspaceId: auditContext.workspaceId || 'executive',
        resultJson: {
          responseStatus: response.status,
          responseTimeMs: duration,
        },
        metadata: {
          method: req.method,
          path: req.nextUrl.pathname,
          input: JSON.stringify(input).substring(0, 1000), // Limit size
        },
      });

      return response;
    } catch (error) {
      // Log failed operation
      const duration = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await AuditLogger.logFailure({
        action: operationType,
        resourceType: operationType.split(':')[0],
        resourceId: auditContext?.projectId,
        projectId: auditContext?.projectId,
        workspaceId: auditContext?.workspaceId || 'executive',
        errorMessage,
        resultJson: {
          durationMs: duration,
        },
      });

      throw error;
    }
  };
}

/**
 * Attach audit context to request (can be called from auth middleware)
 */
export function attachAuditContextToRequest(
  req: NextRequest,
  context: AuditContext
): NextRequest {
  // Attach audit context to request headers for handlers to access
  const newHeaders = new Headers(req.headers);
  newHeaders.set('x-audit-actor-id', context.actorId);
  newHeaders.set('x-audit-actor-type', context.actorType);
  if (context.actorEmail) {
    newHeaders.set('x-audit-actor-email', context.actorEmail);
  }
  if (context.projectId) {
    newHeaders.set('x-audit-project-id', context.projectId);
  }
  if (context.workspaceId) {
    newHeaders.set('x-audit-workspace-id', context.workspaceId);
  }

  return new NextRequest(req.url, {
    method: req.method,
    headers: newHeaders,
    body: req.body,
    cache: req.cache,
    credentials: req.credentials,
    redirect: req.redirect,
    referrer: req.referrer,
    signal: req.signal,
  });
}

/**
 * Get audit context from request
 */
function getAuditContextFromRequest(req: NextRequest): AuditContext {
  return {
    actorId: req.headers.get('x-audit-actor-id') || 'unknown',
    actorType: (req.headers.get('x-audit-actor-type') as AuditContext['actorType']) || 'system',
    actorEmail: req.headers.get('x-audit-actor-email') || undefined,
    projectId: req.headers.get('x-audit-project-id') || undefined,
    workspaceId: req.headers.get('x-audit-workspace-id') || 'executive',
  };
}

/**
 * Audit logger for auth events
 */
export class AuditAuth {
  /**
   * Log successful login
   */
  static async logLogin(
    userId: string,
    email: string,
    ipAddress: string,
    userAgent: string
  ) {
    return await AuditLogger.logWithActor({
      action: 'login',
      resourceType: 'user',
      actorId: userId,
      actorType: 'user',
      actorEmail: email,
      status: 'success',
      metadata: {
        ipAddress,
        userAgent,
      },
    });
  }

  /**
   * Log failed login attempt
   */
  static async logFailedLogin(
    email: string,
    ipAddress: string,
    userAgent: string,
    reason: string
  ) {
    return await AuditLogger.logWithActor({
      action: 'login',
      resourceType: 'user',
      actorId: 'unknown',
      actorType: 'system',
      status: 'failure',
      errorMessage: reason,
      metadata: {
        ipAddress,
        userAgent,
        email,
      },
    });
  }

  /**
   * Log logout
   */
  static async logLogout(userId: string, email: string) {
    return await AuditLogger.logWithActor({
      action: 'logout',
      resourceType: 'user',
      actorId: userId,
      actorType: 'user',
      actorEmail: email,
      status: 'success',
    });
  }

  /**
   * Log session creation
   */
  static async logSessionCreate(
    userId: string,
    sessionId: string,
    ipAddress: string
  ) {
    return await AuditLogger.logWithActor({
      action: 'session_create',
      resourceType: 'user',
      actorId: userId,
      actorType: 'user',
      status: 'success',
      metadata: {
        sessionId,
        ipAddress,
      },
    });
  }

  /**
   * Log session destruction
   */
  static async logSessionDestroy(userId: string, sessionId: string) {
    return await AuditLogger.logWithActor({
      action: 'session_destroy',
      resourceType: 'user',
      actorId: userId,
      actorType: 'user',
      status: 'success',
      metadata: {
        sessionId,
      },
    });
  }
}
