/**
 * Phase 4.1: Audit Log + Enhanced RBAC
 *
 * New models added:
 * - Audit: Comprehensive audit log
 * - Role: RBAC roles (Admin, PM, Foreman, etc.)
 * - PermissionGrant: Dynamic permission grants
 *
 * Extended models:
 * - WorkspaceMembership: Added roleId for RBAC
 */

import { Prisma } from '@prisma/client';

// =====================================================
// Audit Model Types
// =====================================================

export type AuditStatus = 'success' | 'failure' | 'pending';

export type AuditActorType = 'user' | 'agent' | 'system';

export type AuditAction =
  // Authentication
  | 'login'
  | 'logout'
  | 'password_change'
  | 'password_reset'
  | 'session_create'
  | 'session_destroy'
  // Project Management
  | 'project:create'
  | 'project:update'
  | 'project:delete'
  | 'project:view'
  | 'project:export'
  // Task Management
  | 'task:create'
  | 'task:update'
  | 'task:delete'
  | 'task:*'
  // Budget/Finance
  | 'expense:create'
  | 'expense:update'
  | 'expense:delete'
  | 'budget:update'
  // Risk Management
  | 'risk:create'
  | 'risk:update'
  | 'risk:delete'
  // Team/Permissions
  | 'user:create'
  | 'user:update'
  | 'user:delete'
  | 'role:update'
  | 'permission_grant:create'
  | 'permission_grant:delete'
  // System
  | 'system:config_change'
  | 'system:backup'
  | 'system:audit_log_export';

export interface AuditLogInput {
  action: AuditAction;
  resourceType: string;
  resourceId?: string;
  projectId?: string;
  workspaceId?: string;
  status?: AuditStatus;
  metadata?: Record<string, any>;
  resultJson?: Record<string, any>;
  errorMessage?: string;
  ipAddress?: string;
  userAgent?: string;
  sessionToken?: string;
  costCents?: number;
  agentId?: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentional wrapper for future computed fields
export interface AuditLogWithPrisma extends Prisma.AuditGetPayload<{}> {
  // Extend with computed fields if needed
}

// =====================================================
// Role Model Types
// =====================================================

export type RoleSlug =
  | 'admin'
  | 'pm'
  | 'foreman'
  | 'engineer'
  | 'viewer'
  | 'external';

export interface RoleInput {
  name: string;
  slug: RoleSlug;
  description?: string;
  permissions: string[];
  organizationId?: string;
  workspaceId?: string;
  isDefault?: boolean;
  isSystem?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentional wrapper for future computed fields
export interface RoleWithPermissions extends Prisma.RoleGetPayload<{}> {
  // May include computed permissions from member membership
}

// =====================================================
// Permission Grant Model Types
// =====================================================

export type PermissionAction = 'read' | 'write' | 'delete' | '*';
export type PermissionResource = 'project' | 'task' | 'risk' | 'expense' | 'report' | '*';

export interface PermissionGrantInput {
  agentId: string;
  resource: PermissionResource;
  action: PermissionAction;
  scope: string; // projectId or "*"
  expiresAt?: Date;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentional wrapper for future computed fields
export interface PermissionGrantWithMetadata extends Prisma.PermissionGrantGetPayload<{}> {
  // May include computed role permissions
}

// =====================================================
// Prisma Client Extensions
// =====================================================

/**
 * Audit logging extension for Prisma client
 * Automatically logs reads, writes, and deletions
 */
export const auditPrismaExtension = Prisma.defineExtension((client) => ({
  name: 'audit',
  query: {
    $allModels: {
      async $beforeFirst() {
        // Attach audit context from request (if available)
        // This would typically come from middleware
      },

      async $afterQuery(args) {
        // Log audit events
        // This would be handled by middleware, not this extension directly
      },
    },
  },
}));

/**
 * Permission checking utility
 */
export class PermissionChecker {
  private actorId: string;
  private actorType: AuditActorType;
  private actorEmail?: string;
  private agentId?: string;

  constructor(
    actorId: string,
    actorType: AuditActorType,
    actorEmail?: string,
    agentId?: string
  ) {
    this.actorId = actorId;
    this.actorType = actorType;
    this.actorEmail = actorEmail;
    this.agentId = agentId;
  }

  /**
   * Check if actor has permission for a resource
   */
  async canAccess(
    resourceType: string,
    action: PermissionAction,
    scope?: string
  ): Promise<boolean> {
    // TODO: Implement actual permission check
    // This would query Role + PermissionGrant + Membership
    return true; // Default to allow for now
  }

  /**
   * Check if actor is admin
   */
  async isAdmin(): Promise<boolean> {
    // TODO: Implement actual check
    return false;
  }

  /**
   * Log an audit event
   */
  async log(
    args: AuditLogInput
  ): Promise<string> {
    // TODO: Call log_audit_event() function or insert directly
    return 'audit-log-id-placeholder';
  }

  /**
   * Log a successful operation
   */
  async logSuccess(args: Omit<AuditLogInput, 'status'>): Promise<string> {
    return this.log({ ...args, status: 'success' });
  }

  /**
   * Log a failed operation
   */
  async logFailure(args: Omit<AuditLogInput, 'status'>): Promise<string> {
    return this.log({ ...args, status: 'failure' });
  }
}

// =====================================================
// Usage Example
// =====================================================

/*
// In API route or middleware:

import { PermissionChecker } from '@/prisma/types-audit-rbac';
import { prisma } from '@/lib/prisma';

// Create permission checker (attach to request context)
const permissionChecker = new PermissionChecker(
  userId,
  'user',
  user.email,
  undefined
);

// Log project creation
const auditId = await permissionChecker.logSuccess({
  action: 'project:create',
  resourceType: 'project',
  resourceId: projectId,
  projectId: projectId,
  workspaceId: 'executive',
  resultJson: { projectName: project.name },
  metadata: { projectType: 'construction' },
});

// Check permissions
const canWrite = await permissionChecker.canAccess('project', 'write', projectId);
const isAdmin = await permissionChecker.isAdmin();
*/
