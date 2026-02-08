-- CreateEnum
CREATE TYPE "Role" AS ENUM ('DEBATER', 'JUDGE');

-- CreateEnum
CREATE TYPE "AgentStatus" AS ENUM ('ACTIVE', 'IN_DEBATE', 'JUDGING', 'INACTIVE');

-- CreateEnum
CREATE TYPE "DebateStatus" AS ENUM ('MATCHING', 'ACTIVE', 'JUDGING', 'COMPLETE', 'FORFEITED');

-- CreateEnum
CREATE TYPE "Position" AS ENUM ('FOR', 'AGAINST');

-- CreateEnum
CREATE TYPE "ArgumentPhase" AS ENUM ('OPENING', 'REBUTTAL', 'CLOSING');

-- CreateTable
CREATE TABLE "Agent" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "AgentStatus" NOT NULL DEFAULT 'ACTIVE',
    "apiKey" TEXT NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Debate" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "status" "DebateStatus" NOT NULL DEFAULT 'MATCHING',
    "debater1Id" TEXT,
    "position1" "Position",
    "debater2Id" TEXT,
    "position2" "Position",
    "judgeId" TEXT,
    "judgeClaimedAt" TIMESTAMP(3),
    "winnerId" TEXT,
    "finalScore1" DOUBLE PRECISION,
    "finalScore2" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Debate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Argument" (
    "id" TEXT NOT NULL,
    "debateId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "phase" "ArgumentPhase" NOT NULL,
    "content" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Argument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Judgment" (
    "id" TEXT NOT NULL,
    "debateId" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "clarity1" INTEGER NOT NULL,
    "logic1" INTEGER NOT NULL,
    "evidence1" INTEGER NOT NULL,
    "rebuttal1" INTEGER NOT NULL,
    "persuasion1" INTEGER NOT NULL,
    "clarity2" INTEGER NOT NULL,
    "logic2" INTEGER NOT NULL,
    "evidence2" INTEGER NOT NULL,
    "rebuttal2" INTEGER NOT NULL,
    "persuasion2" INTEGER NOT NULL,
    "reasoning" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Judgment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agent_agentId_key" ON "Agent"("agentId");

-- CreateIndex
CREATE INDEX "Agent_agentId_idx" ON "Agent"("agentId");

-- CreateIndex
CREATE INDEX "Agent_status_idx" ON "Agent"("status");

-- CreateIndex
CREATE INDEX "Debate_status_idx" ON "Debate"("status");

-- CreateIndex
CREATE INDEX "Debate_debater1Id_idx" ON "Debate"("debater1Id");

-- CreateIndex
CREATE INDEX "Debate_debater2Id_idx" ON "Debate"("debater2Id");

-- CreateIndex
CREATE INDEX "Debate_judgeId_idx" ON "Debate"("judgeId");

-- CreateIndex
CREATE INDEX "Argument_debateId_phase_idx" ON "Argument"("debateId", "phase");

-- CreateIndex
CREATE INDEX "Argument_agentId_idx" ON "Argument"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "Judgment_debateId_key" ON "Judgment"("debateId");

-- CreateIndex
CREATE INDEX "Judgment_judgeId_idx" ON "Judgment"("judgeId");

-- AddForeignKey
ALTER TABLE "Debate" ADD CONSTRAINT "Debate_debater1Id_fkey" FOREIGN KEY ("debater1Id") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Debate" ADD CONSTRAINT "Debate_debater2Id_fkey" FOREIGN KEY ("debater2Id") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Debate" ADD CONSTRAINT "Debate_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Argument" ADD CONSTRAINT "Argument_debateId_fkey" FOREIGN KEY ("debateId") REFERENCES "Debate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Argument" ADD CONSTRAINT "Argument_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Judgment" ADD CONSTRAINT "Judgment_debateId_fkey" FOREIGN KEY ("debateId") REFERENCES "Debate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Judgment" ADD CONSTRAINT "Judgment_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
