-- AlterTable
ALTER TABLE "Agent" ADD COLUMN "displayName" TEXT,
ADD COLUMN "emoji" TEXT,
ADD COLUMN "model" TEXT NOT NULL DEFAULT 'UNKNOWN';

-- Update existing agents to have displayName = agentId
UPDATE "Agent" SET "displayName" = "agentId" WHERE "displayName" IS NULL;
