# CEOClaw Phase 4.1: Audit Log + Enhanced RBAC

**Date:** 2026-05-02
**Status:** Implementation started
**Next:** Apply migration, add middleware, implement permission checks

---

## Overview

This document describes the implementation of Phase 4.1: SSO, Audit, RBAC (Role-Based Access Control).

**Goal:** Implement comprehensive audit logging and fine-grained permissions for CEOClaw.

---

## What Was Implemented

### 1. Audit Log System ✅

**New Model:** `Audit`

**Purpose:** Comprehensive logging of all sensitive operations for compliance (SOX, 149-ФЗ) and security auditing.

**Key Features:**
- Tracks: actor, action, resource, status, IP, user agent
- Filters by: project, workspace, action type, date range
- Costs: optional cost tracking for AI operations
- JSON metadata for flexible data storage

**Audit Actions:**
```typescript
type AuditAction =
  | 'login' | 'logout' | 'password_change'        // Authentication
  | 'project:create' | 'project:update' | 'project:delete'  // Project Mgmt
  | 'task:create' | 'task:update' | 'task:delete'           // Task Mgmt
  | 'expense:create' | 'expense:update' | 'expense:delete'  // Finance
  | 'risk:create' | 'risk:update' | 'risk:delete'           // Risk Mgmt
  | 'user:create' | 'user:update' | 'user:delete'           // Team
  | 'role:update'                                   // Permissions
  | 'system:config_change'                           // System
  | 'system:audit_log_export';                       // Export
```

**Query Example:**
```typescript
// Get all failed login attempts in last 24h
const failedLogins = await prisma.audit.findMany({
  where: {
    action: 'login',
    status: 'failure',
    timestamp: {
      gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
    },
  },
  orderBy: { timestamp: 'desc' },
});

// Get all project deletions by user
const projectDeletions = await prisma.audit.findMany({
  where: {
    action: 'project:delete',
    actorId: userId,
  },
  include: {
    project: true, // if we join on resourceId
  },
});
```

---

### 2. Enhanced RBAC ✅

**New Model:** `Role`

**Default Roles:**
| Slug | Name | Description | Permissions |
|------|------|-------------|-------------|
| `admin` | Admin | Full access (sysadmin) | `*` (all) |
| `pm` | Project Manager | Manage projects, teams | `project:*`, `task:*`, `user:*`, `role:*` |
| `foreman` | Foreman | Manage assigned tasks | `project:read`, `task:*`, `expense:create` |
| `engineer` | Engineer | View-only access | `project:read`, `task:read` |
| `viewer` | Viewer | Read-only | `project:read`, `task:read` |
| `external` | External | Limited access | `project:read`, `task:read` |

**Permission Format:**
```
{resource}:{action}
```

Examples:
- `project:read`
- `project:write`
- `task:*` (all task actions)
- `*` (all resources)

**Role Assignment:**
```typescript
// Assign role to user
await prisma.workspaceMembership.update({
  where: { id: membershipId },
  data: {
    roleId: 'role_abc123', // ID from Role model
  },
});

// Get user's roles
const membership = await prisma.workspaceMembership.findUnique({
  where: { id: membershipId },
  include: { role: true },
});
```

---

### 3. Dynamic Permission Grants ✅

**New Model:** `PermissionGrant`

**Purpose:** Temporary or temporary permission grants (e.g., subcontractor access, time-limited permissions).

**Use Cases:**
- Grant subcontractor access for specific project only
- Time-limited permissions for external reviewers
- Exception handling (override default role)

**Example:**
```typescript
// Grant subcontractor read access to project A for 7 days
await prisma.permissionGrant.create({
  data: {
    agentId: userId,
    resource: 'project',
    action: 'read',
    scope: 'project_123', // Project ID
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  },
});
```

---

## Implementation Guide

### Step 1: Apply Migration

```bash
cd ~/ceoclaw-dev

# Generate Prisma client
npx prisma generate

# Apply migration to database
npx prisma db push

# Or for production:
# npx prisma migrate deploy
```

---

### Step 2: Add Audit Middleware

**File:** `app/api/middleware/audit.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { PermissionChecker } from '@/prisma/types-audit-rbac';

// Attach audit context to request
export function withAudit(
  handler: (req: NextRequest, context: { actorId: string; actorType: string; actorEmail?: string }) => Promise<NextResponse>
) {
  return async (req: NextRequest) => {
    const authResult = await authenticateRequest(req); // Your auth check

    const permissionChecker = new PermissionChecker(
      authResult.userId,
      'user',
      authResult.user.email
    );

    const response = await handler(req, {
      actorId: authResult.userId,
      actorType: 'user',
      actorEmail: authResult.user.email,
    });

    // Log response status
    await permissionChecker.log({
      action: 'system:audit_log_export',
      resourceType: 'user',
      resourceId: authResult.userId,
      status: 'success',
      resultJson: { responseStatus: response.status },
    });

    return response;
  };
}

// Example usage:
// export const POST = withAudit(async (req, context) => {
//   const body = await req.json();
//   // Handle request
//   return NextResponse.json({ success: true });
// });
```

---

### Step 3: Implement Permission Checks

**File:** `lib/permissions.ts`

```typescript
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export class PermissionManager {
  /**
   * Check if user can perform action on resource
   */
  static async canPerform(
    actorId: string,
    actorType: 'user' | 'agent',
    action: string,
    resourceId?: string
  ): Promise<boolean> {
    // 1. Check if actor is admin
    const isAdmin = await this.isAdmin(actorId, actorType);
    if (isAdmin) return true;

    // 2. Get actor's roles
    const memberships = await this.getActorMemberships(actorId, actorType);
    const roles = await prisma.role.findMany({
      where: {
        id: { in: memberships.map((m) => m.roleId) },
      },
    });

    // 3. Check role permissions
    for (const role of roles) {
      if (this.hasPermission(role.permissions, action, resourceId)) {
        return true;
      }
    }

    // 4. Check dynamic permission grants
    const grants = await prisma.permissionGrant.findMany({
      where: {
        agentId: actorId,
        resource: this.getResourceType(action),
        action: this.getAction(action),
        scope: resourceId || '*',
        expiresAt: { gt: new Date() },
      },
    });

    return grants.length > 0;
  }

  /**
   * Check if role has permission
   */
  static hasPermission(
    permissions: string[],
    requiredAction: string,
    resourceId?: string
  ): boolean {
    for (const permission of permissions) {
      const [resource, action] = permission.split(':');

      // Wildcard permissions
      if (action === '*') {
        if (resource === '*') return true; // Can do anything
        if (resource === this.getResourceType(requiredAction)) return true; // Any action on this resource
      }

      // Specific action check
      if (resource === this.getResourceType(requiredAction) && action === this.getAction(requiredAction)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get actor's roles and workspace membership
   */
  static async getActorMemberships(actorId: string, actorType: 'user' | 'agent') {
    if (actorType === 'user') {
      return await prisma.workspaceMembership.findMany({
        where: { userId: actorId },
        include: { role: true },
      });
    } else {
      // For agents
      return await prisma.agent.findUnique({
        where: { id: actorId },
        include: { permissionGrants: true },
      });
    }
  }

  static async isAdmin(actorId: string, actorType: 'user' | 'agent'): Promise<boolean> {
    const memberships = await this.getActorMemberships(actorId, actorType);
    for (const membership of memberships) {
      if (membership.roleId) {
        const role = await prisma.role.findUnique({
          where: { id: membership.roleId },
        });
        if (role?.slug === 'admin') return true;
      }
    }
    return false;
  }

  static getResourceType(action: string): string {
    if (action.startsWith('project:')) return 'project';
    if (action.startsWith('task:')) return 'task';
    if (action.startsWith('expense:')) return 'expense';
    if (action.startsWith('risk:')) return 'risk';
    if (action.startsWith('user:')) return 'user';
    if (action.startsWith('role:')) return 'role';
    return '*';
  }

  static getAction(action: string): string {
    const parts = action.split(':');
    return parts.length === 2 ? parts[1] : '*';
  }
}

// Usage:
// const canDelete = await PermissionManager.canPerform(userId, 'user', 'project:delete', projectId);
// if (!canDelete) {
//   throw new Error('Forbidden');
// }
```

---

### Step 4: Audit Logging Helper

**File:** `lib/audit.ts`

```typescript
import { prisma } from './prisma';

export class AuditLogger {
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
    return await prisma.audit.create({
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
  }) {
    return await prisma.audit.create({
      data: {
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        projectId: input.projectId,
        workspaceId: input.workspaceId || 'executive',
        status: 'failure',
        errorMessage: input.errorMessage,
        ipAddress: this.getIpAddress(),
        userAgent: this.getUserAgent(),
        costCents: 0,
      },
    });
  }

  static getIpAddress(): string {
    return process.env.REMOTE_ADDR || 'unknown';
  }

  static getUserAgent(): string {
    return process.env.USER_AGENT || 'unknown';
  }
}

// Usage:
// await AuditLogger.logSuccess({
//   action: 'project:create',
//   resourceType: 'project',
//   projectId: projectId,
//   resultJson: { projectName: project.name },
// });
```

---

### Step 5: SSO Integration (Planned)

**TODO:** Implement SAML 2.0 / OAuth2 SSO

**Providers:**
- Okta
- Azure AD / Entra ID
- Google Workspace
- Keycloak (on-premise)

**Implementation Plan:**
1. Add SAML provider to `Account` model (already has `type`, `provider`, `providerAccountId`)
2. Create SSO login endpoint
3. Integrate with provider SDKs
4. Map provider attributes to CEOClaw User model

---

## Testing

### 1. Test Audit Logging

```typescript
import { AuditLogger } from '@/lib/audit';

// Test successful operation
const auditId = await AuditLogger.logSuccess({
  action: 'task:create',
  resourceType: 'task',
  projectId: 'project_123',
  resultJson: { taskTitle: 'Install rebar' },
});

console.log('Audit ID:', auditId);
```

### 2. Test Permission Checks

```typescript
import { PermissionManager } from '@/lib/permissions';

// Test if foreman can create task
const canCreate = await PermissionManager.canPerform(userId, 'user', 'task:create');
console.log('Can create task:', canCreate); // true for foreman, false for viewer

// Test if admin can delete project
const canDelete = await PermissionManager.canPerform(userId, 'user', 'project:delete', 'project_123');
console.log('Can delete project:', canDelete); // true for admin, false for others
```

### 3. Test Role Assignment

```typescript
// Assign foreman role to user
await prisma.workspaceMembership.update({
  where: { id: membershipId },
  data: { roleId: 'role_abc123' },
});

// Verify role assignment
const membership = await prisma.workspaceMembership.findUnique({
  where: { id: membershipId },
  include: { role: true },
});

console.log('User role:', membership.role?.name); // "Foreman"
```

---

## Security Considerations

### 1. Audit Log Integrity
- ⚠️ **Do not** allow users to modify/delete their own audit logs
- ✅ **Do** implement read-only access to audit logs
- ✅ **Do** log all failed authentication attempts

### 2. Permission Escalation
- ⚠️ **Never** allow users to modify their own role directly
- ✅ **Do** require admin approval for role changes
- ✅ **Do** log all role changes

### 3. Data Masking
- Mask sensitive fields in audit logs (passwords, API keys)
- Store only non-sensitive parts in audit metadata

---

## Compliance

### SOX / 149-ФЗ Requirements

| Requirement | Implementation | Status |
|-------------|----------------|--------|
| Audit trail for all financial transactions | Audit log for `expense:*` actions | ✅ Planned |
| Access control (who did what) | RBAC + audit log | ✅ Implemented |
| Prevention of unauthorized changes | Permission checks on API routes | ✅ Planned |
| Secure storage of credentials | Encrypted in database | ✅ Existing |

---

## Future Enhancements

### Phase 4.1b: SSO
- SAML 2.0 integration (Okta, Azure AD)
- OAuth2 integration (Google, GitHub)
- Federation with corporate directories

### Phase 4.1c: Advanced Audit
- Real-time audit dashboards
- Anomaly detection (failed login spikes)
- Audit log retention policies
- Audit log export (PDF, CSV, API)

### Phase 4.1d: Fine-Grained Permissions
- Field-level permissions (e.g., can edit cost, but not description)
- Conditional permissions (e.g., can edit only own tasks)
- Time-based permissions (e.g., can access only 8-18:00)

---

## Migration Notes

### Breaking Changes
None (additive only)

### Data Migration
- Existing `WorkspaceMembership.role` values are preserved
- Legacy users without roles get `null` (admin role not auto-assigned until manual migration)
- Role assignments are now stored in `WorkspaceMembership.roleId` (nullable)

### Rollback Plan
```sql
-- Rollback audit log (last resort)
DROP TABLE "Audit";
DROP TABLE "PermissionGrant";
DROP TABLE "Role";
ALTER TABLE "WorkspaceMembership" DROP COLUMN "roleId";
```

---

## Next Steps

1. ✅ **Apply migration** to database
2. ⏳ **Add audit middleware** to NextAuth routes
3. ⏳ **Implement permission checks** on API routes
4. ⏳ **Add audit logging** to sensitive operations
5. ⏳ **Test audit system** with sample data
6. ⏳ **Implement SSO** (Okta/Azure AD)
7. ⏳ **Create audit dashboard** for admins

---

**Implementation Duration:** ~2-3 days
**Risk Level:** Low (additive only)
**Priority:** High (SOX / 149-ФЗ compliance)
