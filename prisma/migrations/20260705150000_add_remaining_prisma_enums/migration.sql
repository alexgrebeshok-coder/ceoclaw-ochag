-- CreateEnum ApprovalStatus, AgentStatus, RoleSlug (idempotent for TEXT columns in production)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ApprovalStatus') THEN
    CREATE TYPE "ApprovalStatus" AS ENUM ('pending', 'approved', 'rejected', 'expired');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AgentStatus') THEN
    CREATE TYPE "AgentStatus" AS ENUM ('idle', 'running', 'paused', 'error', 'pending_approval', 'terminated');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RoleSlug') THEN
    CREATE TYPE "RoleSlug" AS ENUM ('admin', 'pm', 'foreman', 'engineer', 'viewer', 'external', 'finance');
  END IF;
END $$;

-- Normalize invalid values before casting TEXT -> enum types
UPDATE "Approval"
SET "status" = 'pending'
WHERE "status" NOT IN ('pending', 'approved', 'rejected', 'expired');

UPDATE "Agent"
SET "status" = 'idle'
WHERE "status" NOT IN ('idle', 'running', 'paused', 'error', 'pending_approval', 'terminated');

UPDATE "Role"
SET "slug" = 'viewer'
WHERE "slug" NOT IN ('admin', 'pm', 'foreman', 'engineer', 'viewer', 'external', 'finance');

ALTER TABLE "Approval" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Approval" ALTER COLUMN "status" TYPE "ApprovalStatus" USING ("status"::"ApprovalStatus");
ALTER TABLE "Approval" ALTER COLUMN "status" SET DEFAULT 'pending';

ALTER TABLE "Agent" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Agent" ALTER COLUMN "status" TYPE "AgentStatus" USING ("status"::"AgentStatus");
ALTER TABLE "Agent" ALTER COLUMN "status" SET DEFAULT 'idle';

ALTER TABLE "Role" ALTER COLUMN "slug" TYPE "RoleSlug" USING ("slug"::"RoleSlug");
