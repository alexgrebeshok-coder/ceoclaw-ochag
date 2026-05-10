-- =====================================================
-- Phase 4.1: Audit Log + Enhanced RBAC
-- Date: 2026-05-02
-- =====================================================

-- =====================================================
-- 1. Audit Log Model
-- =====================================================

CREATE TABLE "Audit" (
    "id" TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(8)))),
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL, -- "user", "agent", "system"
    "actorEmail" TEXT,
    "action" TEXT NOT NULL, -- "login", "logout", "project:create", "project:update", etc.
    "resourceType" TEXT NOT NULL, -- "user", "project", "task", "expense", "*"
    "resourceId" TEXT,
    "projectId" TEXT,
    "workspaceId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "status" TEXT NOT NULL DEFAULT "success", -- "success", "failure", "pending"
    "errorMessage" TEXT,
    "resultJson" JSONB,
    "costCents" INTEGER DEFAULT 0,
    "sessionToken" TEXT,
    "agentId" TEXT
);

-- Indexes for audit queries
CREATE INDEX "audit_timestamp" ON "Audit" ("timestamp" DESC);
CREATE INDEX "audit_actor" ON "Audit" ("actorId", "timestamp" DESC);
CREATE INDEX "audit_action" ON "Audit" ("action", "timestamp" DESC);
CREATE INDEX "audit_resource" ON "Audit" ("resourceType", "resourceId", "timestamp" DESC);
CREATE INDEX "audit_project" ON "Audit" ("projectId", "timestamp" DESC);
CREATE INDEX "audit_workspace" ON "Audit" ("workspaceId", "timestamp" DESC);
CREATE INDEX "audit_status" ON "Audit" ("status", "timestamp" DESC);
CREATE INDEX "audit_ip" ON "Audit" ("ipAddress");

-- =====================================================
-- 2. Role Model (enhanced RBAC)
-- =====================================================

CREATE TABLE "Role" (
    "id" TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(8)))),
    "name" TEXT NOT NULL, -- "Admin", "Project Manager", "Foreman", "Viewer", "External"
    "slug" TEXT NOT NULL UNIQUE, -- "admin", "pm", "foreman", "viewer", "external"
    "description" TEXT,
    "organizationId" TEXT,
    "workspaceId" TEXT DEFAULT 'executive',
    "permissions" JSONB NOT NULL DEFAULT '[]'::jsonb, -- ["project:read", "project:write", "task:create", "*"]
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystem" BOOLEAN NOT NULL DEFAULT false, -- System roles cannot be modified
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Default roles
INSERT INTO "Role" ("name", "slug", "description", "permissions", "isDefault", "isSystem") VALUES
('Admin', 'admin', 'Full access to workspace (sysadmin role)', '["*"]'::jsonb, true, true),
('Project Manager', 'pm', 'Manage projects, tasks, and teams', '["project:read", "project:write", "task:*", "user:*", "role:*"]'::jsonb, true, true),
('Foreman', 'foreman', 'Manage tasks on assigned projects', '["project:read", "task:*", "expense:create"]'::jsonb, true, true),
('Engineer', 'engineer', 'View projects and tasks', '["project:read", "task:read"]'::jsonb, true, true),
('Viewer', 'viewer', 'Read-only access', '["project:read", "task:read"]'::jsonb, true, true),
('External', 'external', 'Limited access (subcontractors, vendors)', '["project:read", "task:read"]'::jsonb, true, true);

-- Indexes
CREATE INDEX "role_slug" ON "Role" ("slug");
CREATE INDEX "role_organization" ON "Role" ("organizationId", "isSystem");
CREATE INDEX "role_workspace" ON "Role" ("workspaceId", "isSystem");

-- =====================================================
-- 3. Enhanced WorkspaceMembership (link role + permissions)
-- =====================================================

-- Add role column to existing WorkspaceMembership
ALTER TABLE "WorkspaceMembership" ADD COLUMN "roleId" TEXT;

-- Add index for role lookups
CREATE INDEX "workspace_membership_role" ON "WorkspaceMembership" ("roleId");

-- Add constraint: roleId must exist or be null (for legacy users without roles)
-- We'll handle this in application code with migrations

-- =====================================================
-- 4. Permission Grant Model (for temporary/dynamic permissions)
-- =====================================================

CREATE TABLE "PermissionGrant" (
    "id" TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(8)))),
    "agentId" TEXT NOT NULL, -- Or userId for user-specific grants
    "resource" TEXT NOT NULL, -- "project", "task", "risk", "expense", "*"
    "action" TEXT NOT NULL, -- "read", "write", "delete", "*"
    "scope" TEXT NOT NULL DEFAULT '*'::text, -- projectId or "*" for all
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "permission_grant_agent" ON "PermissionGrant" ("agentId");
CREATE INDEX "permission_grant_resource_action" ON "PermissionGrant" ("resource", "action");
CREATE INDEX "permission_grant_expires" ON "PermissionGrant" ("expiresAt") WHERE "expiresAt" IS NOT NULL;

-- =====================================================
-- 5. Audit Middleware Helper Functions (PostgreSQL)
-- =====================================================

-- Function to log audit event
CREATE OR REPLACE FUNCTION log_audit_event(
    p_action TEXT,
    p_resourceType TEXT,
    p_resourceId TEXT DEFAULT NULL,
    p_projectId TEXT DEFAULT NULL,
    p_workspaceId TEXT DEFAULT 'executive',
    p_status TEXT DEFAULT 'success',
    p_metadata JSONB DEFAULT '{}'::jsonb,
    p_resultJson JSONB DEFAULT '{}'::jsonb
) RETURNS TEXT AS $$
DECLARE
    v_audit_id TEXT;
BEGIN
    INSERT INTO "Audit" (
        action, resourceType, resourceId,
        projectId, workspaceId, status, metadata, resultJson,
        ipAddress, userAgent, costCents
    ) VALUES (
        p_action, p_resourceType, p_resourceId,
        p_projectId, p_workspaceId, p_status, p_metadata, p_resultJson,
        NULL::TEXT, NULL::TEXT, 0
    ) RETURNING id INTO v_audit_id;

    RETURN v_audit_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 6. Grant Admin Role to Existing Users (for migration)
-- =====================================================

-- Note: This is a one-time migration step. In production, you'd want to be more granular.
-- For now, we'll grant Admin role to users who have created projects
UPDATE "WorkspaceMembership" wm
SET "roleId" = (SELECT id FROM "Role" WHERE slug = 'admin' LIMIT 1)
WHERE wm.organizationId IS NOT NULL
AND NOT EXISTS (
    SELECT 1 FROM "WorkspaceMembership" wm2
    WHERE wm2.roleId IS NOT NULL
    AND wm2.organizationId = wm.organizationId
    AND wm2."roleId" IN (
        SELECT id FROM "Role" WHERE slug IN ('admin', 'pm')
    )
);
