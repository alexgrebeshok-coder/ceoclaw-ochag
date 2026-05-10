/**
 * Audit Logger - Comprehensive audit logging for CEOClaw
 *
 * Logs all sensitive operations for compliance (SOX, 149-ФЗ) and security auditing.
 *
 * Usage:
 * ```typescript
 * import { AuditLogger } from '@/lib/audit';
 *
 * // Log successful operation
 * const auditId = await AuditLogger.logSuccess({
 *   action: 'project:create',
 *   resourceType: 'project',
 *   projectId: projectId,
 *   resultJson: { projectName: project.name },
 * });
 *
 * // Log failed operation
 * await AuditLogger.logFailure({
 *   action: 'expense:create',
 *   resourceType: 'expense',
 *   projectId: projectId,
 *   errorMessage: 'Insufficient funds',
 * });
 * ```
 */

import { prisma } from './prisma';

export class AuditLogger {
  /**
   * Get client IP address from request
   */
  private static getIpAddress(): string {
    return process.env.REMOTE_ADDR || process.env.X_REAL_IP || process.env.X_FORWARDED_FOR || 'unknown';
  }

  /**
   * Get user agent from request
   */
  private static getUserAgent(): string {
    return process.env.USER_AGENT || process.env.ELLIPSE_USER_AGENT || 'unknown';
  }

  /**
   * Log a successful operation
   */
  static async logSuccess(input: {
    action: string;
    resourceType: string;
    resourceId?: string;
    projectId?: string;
    workspaceId?: string;
    resultJson?: Record<string, any>;
    metadata?: Record<string, any>;
  }) {
    try {
      const audit = await prisma.audit.create({
        data: {
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          projectId: input.projectId,
          workspaceId: input.workspaceId || 'executive',
          status: 'success',
          resultJson: input.resultJson || {},
          metadata: input.metadata || {},
          ipAddress: this.getIpAddress(),
          userAgent: this.getUserAgent(),
          costCents: 0,
        },
      });

      return audit;
    } catch (error) {
      console.error('Failed to log audit success:', error);
      // Don't throw - audit logging failures shouldn't break operations
      return null;
    }
  }

  /**
   * Log a failed operation
   */
  static async logFailure(input: {
    action: string;
    resourceType: string;
    resourceId?: string;
    projectId?: string;
    workspaceId?: string;
    errorMessage: string;
    resultJson?: Record<string, any>;
    metadata?: Record<string, any>;
  }) {
    try {
      const audit = await prisma.audit.create({
        data: {
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          projectId: input.projectId,
          workspaceId: input.workspaceId || 'executive',
          status: 'failure',
          errorMessage: input.errorMessage,
          resultJson: input.resultJson || {},
          metadata: input.metadata || {},
          ipAddress: this.getIpAddress(),
          userAgent: this.getUserAgent(),
          costCents: 0,
        },
      });

      return audit;
    } catch (error) {
      console.error('Failed to log audit failure:', error);
      // Don't throw - audit logging failures shouldn't break operations
      return null;
    }
  }

  /**
   * Log an audit event with specific actor information
   */
  static async logWithActor(input: {
    action: string;
    resourceType: string;
    actorId: string;
    actorType: 'user' | 'agent' | 'system';
    actorEmail?: string;
    resourceId?: string;
    projectId?: string;
    workspaceId?: string;
    status?: 'success' | 'failure' | 'pending';
    resultJson?: Record<string, any>;
    metadata?: Record<string, any>;
    errorMessage?: string;
  }) {
    try {
      const audit = await prisma.audit.create({
        data: {
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          projectId: input.projectId,
          workspaceId: input.workspaceId || 'executive',
          status: input.status || 'pending',
          resultJson: input.resultJson || {},
          metadata: input.metadata || {},
          ipAddress: this.getIpAddress(),
          userAgent: this.getUserAgent(),
          costCents: 0,
          actorId: input.actorId,
          actorType: input.actorType,
          actorEmail: input.actorEmail,
          errorMessage: input.errorMessage,
        },
      });

      return audit;
    } catch (error) {
      console.error('Failed to log audit with actor:', error);
      return null;
    }
  }

  /**
   * Log AI operation cost
   */
  static async logAiCost(input: {
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    costRub: number;
    projectId?: string;
    agentId?: string;
    runId?: string;
    workspaceId?: string;
  }) {
    try {
      const audit = await prisma.audit.create({
        data: {
          action: 'system:ai_operation',
          resourceType: 'ai',
          projectId: input.projectId,
          workspaceId: input.workspaceId || 'executive',
          status: 'success',
          resultJson: {
            provider: input.provider,
            model: input.model,
            inputTokens: input.inputTokens,
            outputTokens: input.outputTokens,
            costUsd: input.costUsd,
            costRub: input.costRub,
          },
          metadata: {
            agentId: input.agentId,
            runId: input.runId,
          },
          ipAddress: this.getIpAddress(),
          userAgent: this.getUserAgent(),
          costCents: Math.round(input.costUsd * 100), // Convert USD to cents
        },
      });

      return audit;
    } catch (error) {
      console.error('Failed to log AI cost:', error);
      return null;
    }
  }

  /**
   * Bulk log multiple audit events (for batch operations)
   */
  static async logBulk(events: Array<{
    action: string;
    resourceType: string;
    actorId: string;
    actorType: 'user' | 'agent' | 'system';
    resourceId?: string;
    projectId?: string;
    workspaceId?: string;
    status?: 'success' | 'failure' | 'pending';
    resultJson?: Record<string, any>;
  }>) {
    try {
      const audits = await prisma.audit.createMany({
        data: events.map((event) => ({
          action: event.action,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          projectId: event.projectId,
          workspaceId: event.workspaceId || 'executive',
          status: event.status || 'pending',
          resultJson: event.resultJson || {},
          ipAddress: this.getIpAddress(),
          userAgent: this.getUserAgent(),
          costCents: 0,
          actorId: event.actorId,
          actorType: event.actorType,
        })),
        skipDuplicates: true,
      });

      return audits;
    } catch (error) {
      console.error('Failed to log bulk audit events:', error);
      return null;
    }
  }
}
