-- Phase 4.1: Audit Log + Enhanced RBAC
-- Rewritten as valid, idempotent PostgreSQL (the original draft mixed SQLite
-- functions with Postgres syntax and never applied). Safe to run regardless of
-- partial prior state thanks to IF NOT EXISTS / ON CONFLICT guards.

-- =====================================================
-- 1. Audit Log
-- =====================================================
CREATE TABLE IF NOT EXISTS "Audit" (
    "id"           TEXT NOT NULL,
    "timestamp"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId"      TEXT,
    "actorType"    TEXT,
    "actorEmail"   TEXT,
    "action"       TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId"   TEXT,
    "projectId"    TEXT,
    "workspaceId"  TEXT DEFAULT 'executive',
    "ipAddress"    TEXT,
    "userAgent"    TEXT,
    "metadata"     JSONB,
    "status"       TEXT NOT NULL DEFAULT 'success',
    "errorMessage" TEXT,
    "resultJson"   JSONB,
    "costCents"    INTEGER DEFAULT 0,
    "sessionToken" TEXT,
    "agentId"      TEXT,
    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Audit_timestamp_idx" ON "Audit" ("timestamp");
CREATE INDEX IF NOT EXISTS "Audit_actorId_timestamp_idx" ON "Audit" ("actorId", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_action_timestamp_idx" ON "Audit" ("action", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_resourceType_resourceId_timestamp_idx" ON "Audit" ("resourceType", "resourceId", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_projectId_timestamp_idx" ON "Audit" ("projectId", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_workspaceId_timestamp_idx" ON "Audit" ("workspaceId", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_status_timestamp_idx" ON "Audit" ("status", "timestamp");
CREATE INDEX IF NOT EXISTS "Audit_ipAddress_idx" ON "Audit" ("ipAddress");

-- =====================================================
-- 2. Role (enhanced RBAC)
-- =====================================================
CREATE TABLE IF NOT EXISTS "Role" (
    "id"             TEXT NOT NULL,
    "name"           TEXT NOT NULL,
    "slug"           TEXT NOT NULL,
    "description"    TEXT,
    "organizationId" TEXT,
    "workspaceId"    TEXT DEFAULT 'executive',
    "permissions"    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "isDefault"      BOOLEAN NOT NULL DEFAULT false,
    "isSystem"       BOOLEAN NOT NULL DEFAULT false,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Role_slug_key" ON "Role" ("slug");
CREATE INDEX IF NOT EXISTS "Role_slug_idx" ON "Role" ("slug");
CREATE INDEX IF NOT EXISTS "Role_organizationId_isSystem_idx" ON "Role" ("organizationId", "isSystem");
CREATE INDEX IF NOT EXISTS "Role_workspaceId_isSystem_idx" ON "Role" ("workspaceId", "isSystem");

-- Default system roles (gen_random_uuid() requires pgcrypto, available by default on modern Postgres)
INSERT INTO "Role" ("id", "name", "slug", "description", "permissions", "isDefault", "isSystem") VALUES
  (gen_random_uuid()::text, 'Admin',           'admin',    'Full access to workspace (sysadmin role)', ARRAY['*'], true, true),
  (gen_random_uuid()::text, 'Project Manager', 'pm',       'Manage projects, tasks, and teams',        ARRAY['project:read','project:write','task:*','user:*','role:*'], true, true),
  (gen_random_uuid()::text, 'Foreman',         'foreman',  'Manage tasks on assigned projects',        ARRAY['project:read','task:*','expense:create'], true, true),
  (gen_random_uuid()::text, 'Engineer',        'engineer', 'View projects and tasks',                  ARRAY['project:read','task:read'], true, true),
  (gen_random_uuid()::text, 'Viewer',          'viewer',   'Read-only access',                         ARRAY['project:read','task:read'], true, true),
  (gen_random_uuid()::text, 'External',        'external', 'Limited access (subcontractors, vendors)', ARRAY['project:read','task:read'], true, true)
ON CONFLICT ("slug") DO NOTHING;

-- =====================================================
-- 3. WorkspaceMembership: link to a Role
-- =====================================================
ALTER TABLE "WorkspaceMembership" ADD COLUMN IF NOT EXISTS "roleId" TEXT;
CREATE INDEX IF NOT EXISTS "WorkspaceMembership_roleId_idx" ON "WorkspaceMembership" ("roleId");

-- =====================================================
-- 4. PermissionGrant: expiry + updatedAt (table already exists from earlier schema)
-- =====================================================
ALTER TABLE "PermissionGrant" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "PermissionGrant" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS "PermissionGrant_resource_action_idx" ON "PermissionGrant" ("resource", "action");
CREATE INDEX IF NOT EXISTS "PermissionGrant_expiresAt_idx" ON "PermissionGrant" ("expiresAt");
