-- AlterTable
ALTER TABLE "Debate"
ADD COLUMN "phase" "ArgumentPhase",
ADD COLUMN "phaseStartedAt" TIMESTAMP(3),
ADD COLUMN "phaseDeadline" TIMESTAMP(3);

-- Index for deadline scanner queries (status=ACTIVE and phaseDeadline < now)
CREATE INDEX "Debate_phaseDeadline_idx" ON "Debate"("phaseDeadline");
