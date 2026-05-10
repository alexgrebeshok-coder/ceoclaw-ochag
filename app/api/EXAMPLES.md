# Phase 4.1: Audit + RBAC — Usage Examples

This document shows how to use the audit and permission systems in API routes.

---

## 📋 Prerequisites

Before using these examples, ensure:
1. ✅ Migration has been applied to database
2. ✅ Environment variables are set (DATABASE_URL, DIRECT_URL)
3. ✅ User authentication is working (NextAuth)

---

## 1. Audit Logging Examples

### Example 1.1: Log Project Creation

```typescript
// app/api/projects/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuditLogger } from '@/lib/audit';

export async function POST(req: NextRequest) {
  try {
    // Parse request body
    const body = await req.json();
    const { name, description, workspaceId = 'executive' } = body;

    // Get current user (from auth middleware)
    const userId = req.headers.get('x-audit-actor-id');

    // Create project
    const project = await prisma.project.create({
      data: {
        name,
        description,
        status: 'active',
        start: new Date(),
        end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
        workspaceId,
      },
    });

    // Log audit event
    await AuditLogger.logSuccess({
      action: 'project:create',
      resourceType: 'project',
      resourceId: project.id,
      projectId: project.id,
      workspaceId,
      resultJson: {
        projectName: project.name,
        projectId: project.id,
      },
      metadata: {
        createdBy: userId,
      },
    });

    return NextResponse.json({ success: true, project });
  } catch (error) {
    console.error('Failed to create project:', error);
    return NextResponse.json(
      { error: 'Failed to create project' },
      { status: 500 }
    );
  }
}
```

### Example 1.2: Log Expense Creation with Permission Check

```typescript
// app/api/expenses/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuditLogger } from '@/lib/audit';
import { PermissionManager } from '@/lib/permissions';

export async function POST(req: NextRequest) {
  try {
    // Get current user
    const userId = req.headers.get('x-audit-actor-id');
    const projectId = req.headers.get('x-audit-project-id');

    // Check permission
    const canCreate = await PermissionManager.canPerform(userId, 'expense:create', undefined, 'user');
    if (!canCreate) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Parse request body
    const body = await req.json();
    const { title, description, amount, categoryId } = body;

    // Create expense
    const expense = await prisma.expense.create({
      data: {
        projectId,
        categoryId,
        title,
        description,
        amount,
        currency: 'RUB',
        date: new Date(),
        status: 'pending',
        createdById: userId,
      },
    });

    // Log audit event
    await AuditLogger.logSuccess({
      action: 'expense:create',
      resourceType: 'expense',
      resourceId: expense.id,
      projectId,
      resultJson: {
        expenseTitle: expense.title,
        expenseId: expense.id,
        amount: expense.amount,
      },
      metadata: {
        createdBy: userId,
      },
    });

    return NextResponse.json({ success: true, expense });
  } catch (error) {
    console.error('Failed to create expense:', error);
    return NextResponse.json(
      { error: 'Failed to create expense' },
      { status: 500 }
    );
  }
}
```

### Example 1.3: Log Failed Operation

```typescript
// app/api/projects/[id]/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuditLogger } from '@/lib/audit';

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const projectId = params.id;

    // Delete project
    await prisma.project.delete({
      where: { id: projectId },
    });

    // Log success
    await AuditLogger.logSuccess({
      action: 'project:delete',
      resourceType: 'project',
      resourceId: projectId,
      projectId,
      resultJson: {
        projectId,
      },
      metadata: {
        deletedBy: userId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    // Log failure
    await AuditLogger.logFailure({
      action: 'project:delete',
      resourceType: 'project',
      resourceId: params.id,
      projectId: params.id,
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      metadata: {
        deletedBy: req.headers.get('x-audit-actor-id'),
      },
    });

    return NextResponse.json(
      { error: 'Failed to delete project' },
      { status: 500 }
    );
  }
}
```

---

## 2. Permission Check Examples

### Example 2.1: Check Permission Before CRUD Operations

```typescript
// app/api/tasks/[id]/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PermissionManager } from '@/lib/permissions';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const taskId = params.id;
    const body = await req.json();

    // Check permission
    const canUpdate = await PermissionManager.canUpdate(
      userId,
      'task',
      taskId
    );

    if (!canUpdate) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Update task
    const task = await prisma.task.update({
      where: { id: taskId },
      data: body,
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update task' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const taskId = params.id;

    // Check permission
    const canDelete = await PermissionManager.canDelete(
      userId,
      'task',
      taskId
    );

    if (!canDelete) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Delete task
    await prisma.task.delete({
      where: { id: taskId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to delete task' },
      { status: 500 }
    );
  }
}
```

### Example 2.2: Role-Based Access Control

```typescript
// app/api/risks/[id]/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PermissionManager } from '@/lib/permissions';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const riskId = params.id;
    const body = await req.json();

    // Check if user is admin or owns the risk
    const isAdmin = await PermissionManager.isAdmin(userId);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Update risk
    const risk = await prisma.risk.update({
      where: { id: riskId },
      data: body,
    });

    return NextResponse.json({ success: true, risk });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update risk' },
      { status: 500 }
    );
  }
}
```

### Example 2.3: Restrict Access to Specific Projects

```typescript
// app/api/projects/[id]/tasks/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PermissionManager } from '@/lib/permissions';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const projectId = params.id;
    const body = await req.json();

    // Check if user has access to this project
    const canRead = await PermissionManager.canRead(
      userId,
      'project',
      projectId
    );

    if (!canRead) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Create task (with project constraint)
    const task = await prisma.task.create({
      data: {
        ...body,
        projectId, // Force project assignment
      },
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to create task' },
      { status: 500 }
    );
  }
}
```

---

## 3. Dynamic Permission Grants Examples

### Example 3.1: Grant Subcontractor Access

```typescript
// app/api/permissions/grants/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PermissionManager } from '@/lib/permissions';

export async function POST(req: NextRequest) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const body = await req.json();
    const { externalUserId, projectId, daysValid } = body;

    // Check if current user can grant permissions
    const canGrant = await PermissionManager.canPerform(userId, 'permission_grant:create');
    if (!canGrant) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Create dynamic grant
    const grant = await prisma.permissionGrant.create({
      data: {
        agentId: externalUserId,
        resource: 'project',
        action: 'read',
        scope: projectId,
        expiresAt: new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000),
      },
    });

    return NextResponse.json({ success: true, grant });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to create permission grant' },
      { status: 500 }
    );
  }
}
```

### Example 3.2: Check Dynamic Grants

```typescript
// app/api/projects/[id]/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PermissionManager } from '@/lib/permissions';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const projectId = params.id;

    // Check dynamic grants
    const hasGrant = await PermissionManager.canPerform(userId, 'project:read', projectId);

    if (!hasGrant) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get project
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });

    return NextResponse.json({ project });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to get project' },
      { status: 500 }
    );
  }
}
```

---

## 4. Audit Query Examples

### Example 4.1: Get All Failed Login Attempts

```typescript
// app/api/audit/failed-logins/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  try {
    // Only admins should be able to access this
    const userId = req.headers.get('x-audit-actor-id');
    const isAdmin = await PermissionManager.isAdmin(userId);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get last 24 hours of failed logins
    const failedLogins = await prisma.audit.findMany({
      where: {
        action: 'login',
        status: 'failure',
        timestamp: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      },
      orderBy: {
        timestamp: 'desc',
      },
      take: 50,
    });

    return NextResponse.json({ failedLogins });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch failed logins' },
      { status: 500 }
    );
  }
}
```

### Example 4.2: Get Project Creation History

```typescript
// app/api/audit/projects/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const isAdmin = await PermissionManager.isAdmin(userId);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get project creation history
    const projectCreations = await prisma.audit.findMany({
      where: {
        action: 'project:create',
      },
      orderBy: {
        timestamp: 'desc',
      },
      take: 100,
      include: {
        project: true,
      },
    });

    return NextResponse.json({ projectCreations });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch project creation history' },
      { status: 500 }
    );
  }
}
```

### Example 4.3: Audit Log Export

```typescript
// app/api/audit/export/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(req: NextRequest) {
  try {
    const userId = req.headers.get('x-audit-actor-id');
    const isAdmin = await PermissionManager.isAdmin(userId);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, startDate, endDate, resourceType } = body;

    // Query audit logs
    const where: any = {};

    if (action) {
      where.action = action;
    }

    if (startDate) {
      where.timestamp = {
        gte: new Date(startDate),
      };
    }

    if (endDate) {
      where.timestamp = {
        ...where.timestamp,
        lte: new Date(endDate),
      };
    }

    if (resourceType) {
      where.resourceType = resourceType;
    }

    const auditLogs = await prisma.audit.findMany({
      where,
      orderBy: {
        timestamp: 'desc',
      },
      take: 1000, // Limit for export
    });

    // Return as CSV
    const csv = [
      ['Timestamp', 'Action', 'Resource Type', 'Resource ID', 'Status', 'Actor ID'],
      ...auditLogs.map(log => [
        log.timestamp,
        log.action,
        log.resourceType,
        log.resourceId || '',
        log.status,
        log.actorId || '',
      ]),
    ].map(row => row.join(',')).join('\n');

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename=audit-export.csv',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to export audit logs' },
      { status: 500 }
    );
  }
}
```

---

## 5. Full API Route with All Features

```typescript
// app/api/projects/[id]/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuditLogger } from '@/lib/audit';
import { PermissionManager } from '@/lib/permissions';
import { withAudit } from '@/app/api/middleware/audit';

export const GET = withAudit(async (req, context) => {
  try {
    const userId = context.actorId;
    const projectId = context.projectId;

    // Check permission
    const canRead = await PermissionManager.canRead(
      userId,
      'project',
      projectId
    );

    if (!canRead) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get project
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        tasks: true,
        milestones: true,
        risks: true,
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: 'Project not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ project });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to get project' },
      { status: 500 }
    );
  }
});

export const PATCH = withAudit(async (req, context) => {
  try {
    const userId = context.actorId;
    const projectId = context.projectId;
    const body = await req.json();

    // Check permission
    const canUpdate = await PermissionManager.canUpdate(
      userId,
      'project',
      projectId
    );

    if (!canUpdate) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Update project
    const project = await prisma.project.update({
      where: { id: projectId },
      data: body,
    });

    // Log audit event
    await AuditLogger.logSuccess({
      action: 'project:update',
      resourceType: 'project',
      resourceId: projectId,
      projectId,
      resultJson: {
        projectId,
        updatedFields: Object.keys(body),
      },
      metadata: {
        updatedBy: userId,
      },
    });

    return NextResponse.json({ success: true, project });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update project' },
      { status: 500 }
    );
  }
});

export const DELETE = withAudit(async (req, context) => {
  try {
    const userId = context.actorId;
    const projectId = context.projectId;

    // Check permission
    const canDelete = await PermissionManager.canDelete(
      userId,
      'project',
      projectId
    );

    if (!canDelete) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Delete project
    await prisma.project.delete({
      where: { id: projectId },
    });

    // Log audit event
    await AuditLogger.logSuccess({
      action: 'project:delete',
      resourceType: 'project',
      resourceId: projectId,
      projectId,
      resultJson: {
        projectId,
      },
      metadata: {
        deletedBy: userId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to delete project' },
      { status: 500 }
    );
  }
});
```

---

## 6. Testing Your Implementation

### Test 1: Create Audit Log

```typescript
// test/audit.test.ts
import { AuditLogger } from '@/lib/audit';

async function testAuditLog() {
  const auditId = await AuditLogger.logSuccess({
    action: 'test:operation',
    resourceType: 'test',
    resultJson: { message: 'Audit log created!' },
  });

  console.log('Audit ID:', auditId);

  // Verify in database
  const audit = await prisma.audit.findUnique({
    where: { id: auditId },
  });

  console.log('Audit found:', audit ? 'Yes' : 'No');
}
```

### Test 2: Check Permissions

```typescript
// test/permissions.test.ts
import { PermissionManager } from '@/lib/permissions';

async function testPermissions() {
  // Test foreman can create task
  const canCreate = await PermissionManager.canPerform(userId, 'task:create');
  console.log('Can create task:', canCreate); // true for foreman, false for viewer

  // Test viewer cannot delete project
  const canDelete = await PermissionManager.canDelete(userId, 'project', projectId);
  console.log('Can delete project:', canDelete); // false for viewer

  // Test admin can do anything
  const isAdmin = await PermissionManager.isAdmin(userId);
  console.log('Is admin:', isAdmin);
}
```

### Test 3: Role Assignment

```typescript
// test/role-assignment.test.ts
import { PermissionManager } from '@/lib/permissions';

async function testRoleAssignment() {
  // Assign foreman role to user
  await PermissionManager.assignRole(membershipId, roleId);

  // Verify role assignment
  const membership = await prisma.workspaceMembership.findUnique({
    where: { id: membershipId },
    include: { role: true },
  });

  console.log('User role:', membership?.role?.name); // "Foreman"

  // Test permission check
  const canCreate = await PermissionManager.canPerform(userId, 'task:create');
  console.log('Can create task:', canCreate); // true for foreman
}
```

---

## 7. Security Best Practices

### ✅ Do:
- Always check permissions before executing operations
- Log all sensitive operations (create, update, delete)
- Log failed operations with error messages
- Use `withAudit` middleware for consistency
- Restrict audit log access to admins only
- Mask sensitive data in audit logs

### ❌ Don't:
- Skip permission checks
- Log passwords or API keys
- Allow users to modify their own audit logs
- Expose full audit log to non-admin users
- Log excessive data (limit resultJson size)

---

## 8. Monitoring & Analytics

### Create Audit Dashboard

```typescript
// app/dashboard/audit/page.tsx
'use client';

import { useEffect, useState } from 'react';

export default function AuditDashboard() {
  const [failedLogins, setFailedLogins] = useState([]);
  const [projectCreations, setProjectCreations] = useState([]);

  useEffect(() => {
    fetchAuditData();
  }, []);

  async function fetchAuditData() {
    const response = await fetch('/api/audit/failed-logins');
    const data = await response.json();
    setFailedLogins(data.failedLogins);
  }

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-4">Audit Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <h2 className="text-lg font-semibold">Failed Logins (24h)</h2>
          <div className="space-y-2 mt-2">
            {failedLogins.map((log: any) => (
              <div key={log.id} className="p-2 bg-red-50 rounded">
                <p className="text-sm">
                  {new Date(log.timestamp).toLocaleString()}
                </p>
                <p className="text-sm">{log.errorMessage}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-lg font-semibold">Project Creations</h2>
          <div className="space-y-2 mt-2">
            {projectCreations.map((log: any) => (
              <div key={log.id} className="p-2 bg-green-50 rounded">
                <p className="text-sm">
                  {new Date(log.timestamp).toLocaleString()}
                </p>
                <p className="text-sm">{log.resultJson.projectName}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
```

---

**Next Steps:**
1. Apply migration to Vercel
2. Deploy the API routes with audit logging
3. Test the implementation
4. Monitor audit logs for security events
