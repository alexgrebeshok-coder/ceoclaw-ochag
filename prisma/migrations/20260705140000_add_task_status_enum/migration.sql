-- CreateEnum TaskStatus (idempotent for production databases that still store status as TEXT)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TaskStatus') THEN
    CREATE TYPE "TaskStatus" AS ENUM ('todo', 'in_progress', 'blocked', 'done', 'cancelled', 'review');
  END IF;
END $$;

-- Normalize invalid values before casting TEXT -> TaskStatus
UPDATE "Task"
SET "status" = 'todo'
WHERE "status" NOT IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled', 'review');

ALTER TABLE "Task" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Task" ALTER COLUMN "status" TYPE "TaskStatus" USING ("status"::"TaskStatus");
ALTER TABLE "Task" ALTER COLUMN "status" SET DEFAULT 'todo';
