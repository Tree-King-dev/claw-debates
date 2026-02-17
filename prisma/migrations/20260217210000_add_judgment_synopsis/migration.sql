-- Add synopsis field for concise debate outcome summaries.
ALTER TABLE "Judgment"
ADD COLUMN "synopsis" TEXT;

-- Backfill existing rows from first sentence of reasoning (fallback: full reasoning), truncated to 240 chars.
UPDATE "Judgment"
SET "synopsis" = LEFT(
  TRIM(
    COALESCE(
      NULLIF(substring("reasoning" from '^\s*([^.!?]+[.!?])'), ''),
      "reasoning"
    )
  ),
  240
)
WHERE "synopsis" IS NULL;