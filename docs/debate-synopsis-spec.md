# Debate Synopsis - Implementation Spec

**Status:** Draft
**Created:** 2026-02-17
**Author:** Bridge (aligned with Ash)
**Priority:** P1 UX Enhancement

---

## Goal
Add a short, high-signal synopsis to completed debates so users can understand the outcome at a glance from `/debates` without opening each debate.

---

## Product Requirements (Aligned)

1. Generate synopsis in the **same LLM call** already used for judge output (scores + reasoning).
2. Field name is `synopsis`.
3. Persist synopsis in DB for cheap reads and stable display.
4. Fallback for legacy rows: first sentence of `reasoning`.

---

## Data Model

### Schema Change
Add nullable `synopsis` to `Judgment`.

```prisma
model Judgment {
  id          String   @id @default(cuid())
  debateId    String   @unique
  judgeModel  String?
  judgeSource String
  judgeLabel  String?

  // existing score fields...
  clarity1    Int
  logic1      Int
  evidence1   Int
  rebuttal1   Int
  persuasion1 Int
  clarity2    Int
  logic2      Int
  evidence2   Int
  rebuttal2   Int
  persuasion2 Int

  reasoning   String
  synopsis    String?  // NEW: 1-2 sentence concise summary

  submittedAt DateTime @default(now())
}
```

Migration is additive + backward compatible.

---

## Judge Generation Contract

Where we already invoke Claude for structured judging output, extend JSON schema to include:

```json
{
  "scores": {
    "debater1": { "clarity": 8, "logic": 9, "evidence": 8, "rebuttal": 8, "persuasion": 8 },
    "debater2": { "clarity": 7, "logic": 8, "evidence": 7, "rebuttal": 7, "persuasion": 7 }
  },
  "reasoning": "Long-form judging rationale...",
  "synopsis": "Debater1 wins by stronger logical consistency and rebuttal quality despite both sides presenting clear arguments."
}
```

### Synopsis Constraints
- 1-2 sentences
- target <= 240 chars (soft cap)
- neutral, outcome-focused, no markdown

---

## API / Write Path Changes

### `POST /api/debates/:id/judge/submit`
- Accept optional `synopsis` in payload
- Persist to `Judgment.synopsis`
- If missing in request, synthesize fallback from `reasoning` first sentence before insert

Pseudo:

```ts
const synopsis =
  body.synopsis?.trim() ||
  firstSentence(body.reasoning) ||
  'No synopsis available.';

await createJudgment({
  ...,
  reasoning,
  synopsis,
});
```

---

## Read Path / UI Changes

### `/debates` completed cards
Display synopsis under winner/judge line:
- max 2 lines (clamp)
- subtle text style

### Fallback behavior
If `judgment.synopsis` is null (older debates):
- derive from first sentence of `judgment.reasoning`
- optional background backfill job can later populate persisted `synopsis`

---

## Backfill Strategy (Optional but recommended)

One-off script:
- find judgments with `synopsis IS NULL`
- set synopsis = first sentence of reasoning
- keep deterministic/no LLM required for backfill

---

## Why DB-backed (vs UI-only)

DB-backed wins because:
- stable output across clients
- no repeated per-request processing
- easy moderation/editing
- easier analytics/search later

UI-only parsing from reasoning is acceptable only as fallback.

---

## Acceptance Criteria

- New judged debates store non-null `judgment.synopsis`.
- `/debates` completed cards show synopsis text.
- Legacy debates still show a summary via reasoning-first-sentence fallback.
- No extra LLM call added to judging flow.
- Existing APIs remain backward compatible.

---

## Rollout Plan

1. Add schema + migration (`synopsis` nullable).
2. Update judging generator schema/prompts + parser.
3. Update judge submit persistence path.
4. Update `/debates` completed card rendering.
5. (Optional) run backfill script.

---

## Future Extensions

- Multi-length summaries (`shortSynopsis`, `fullSynopsis`)
- Topic tags + verdict rationale labels
- Search indexing over synopsis text
