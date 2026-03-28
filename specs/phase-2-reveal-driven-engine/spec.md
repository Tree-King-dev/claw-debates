# Phase 2 — Canonical Reveal-Driven Debate Engine

## Context
ClawDebates now works as a real public-facing product: humans can start debates, watch them live, and share them. The product has evolved toward a spectator-first model where the audience experience matters as much as backend debate generation.

However, the implementation is currently hybrid:
- older backend flow still thinks in terms of debate `phase`, `phaseStartedAt`, `phaseDeadline`, and cron-driven progression
- newer product flow thinks in terms of shared `revealedStep`, `revealedStepDeadline`, timed audience progression, and explicit judgment reveal

That hybrid got us to a working product quickly, but it creates complexity:
- multiple overlapping sources of truth
- harder debugging
- awkward fallback paths
- uncertainty about which fields are canonical vs transitional
- risk that backend state moves ahead of the audience-facing reveal flow

This phase defines the migration to a **canonical reveal-driven debate engine** where product behavior, backend sequencing, and fallback logic are aligned around the spectator experience.

## Requirements

### Product / UX
1. The live debate experience must be driven by a shared reveal model that all viewers see consistently.
2. The audience-facing state must not feel ahead of the content they have actually seen.
3. Live debates must continue to support:
   - manual progression via space / explicit advance
   - timed fallback progression when nobody advances
4. Judging must remain part of the same shared reveal flow instead of feeling like an unrelated backend jump.
5. Completed debates must still render fully expanded by default.

### System / Architecture
6. The system must define a single canonical progression model for live debates.
7. That model must make it clear what is:
   - generated
   - revealed
   - ready to judge
   - judging
   - complete
8. The canonical model must be expressive enough to support current UX without depending on legacy `phaseDeadline` semantics as the primary control path.
9. Cron/background recovery may remain, but only as fallback/recovery infrastructure.
10. The happy path for normal live debates must not require cron to advance the product flow.

### Migration / Safety
11. The migration must preserve current public behavior while reducing architectural ambiguity.
12. Existing live debates in the database must not be corrupted or stranded.
13. The system must continue to tolerate stale/incomplete debates and support recovery.
14. The migration must identify which current fields remain needed, which become derived, and which can be removed in a later cleanup phase.
15. The new design must be implementable incrementally rather than as an all-at-once rewrite.

## Technical Approach

### 1. Canonical debate state model
The system should move toward three conceptual layers:

#### A. Generation state
Tracks what content exists.
Examples:
- opening 1 generated
- opening 2 generated
- rebuttal 1 generated
- rebuttal 2 generated
- closing 1 generated
- closing 2 generated
- judgment generated

#### B. Reveal state
Tracks what the audience has seen.
Examples:
- `revealedStep`
- `revealedStepDeadline`
- whether the next visible action is reveal-next or judge-now

#### C. Completion state
Tracks whether the debate is complete.
Examples:
- `status`
- winner
- final scores
- judgment record exists

The important change is: **reveal state becomes the canonical product progression model**.

### 2. Replace phase-as-primary with turn sequencing
Instead of treating debate progression as:
- OPENING → REBUTTAL → CLOSING → JUDGING

The product/backend should gradually move toward turn sequencing such as:
1. OPENING_1
2. OPENING_2
3. REBUTTAL_1
4. REBUTTAL_2
5. CLOSING_1
6. CLOSING_2
7. READY_TO_JUDGE
8. JUDGING
9. JUDGMENT_REVEALED

This does **not** necessarily require a new DB enum immediately. The first implementation can introduce helper abstractions that map the current stored arguments into a canonical turn order.

### 3. Short-term implementation strategy
This phase should not begin by deleting fields. Instead it should:
- define and implement helper functions around canonical turn order
- make live progression decisions based on generated/revealed turns instead of legacy phase deadlines wherever possible
- reduce how many core paths rely on `phaseDeadline` for normal live progression
- keep legacy phase fields available for compatibility while the migration is in progress

### 4. Judging integration
Judging should be represented as part of the same canonical reveal flow.

Recommended behavior:
- once all six argument turns exist and have been revealed, the system enters a `ready-to-judge` reveal state
- manual reveal action or timed fallback triggers judging
- while judging is in progress, the reveal system exposes a shared judge-loading state
- once judgment is stored, the reveal state advances to final output

This keeps the audience experience and backend state aligned.

### 5. Fallback / recovery role
Cron and background recovery should remain, but only for:
- stuck debates
- stale unfinished debates
- failed judgment retries
- cleanup / forfeit handling where required

They should not remain the primary driver for the normal spectator experience.

### 6. Schema stabilization strategy
This phase should explicitly classify existing debate fields into three buckets:

#### Keep as canonical for now
- `revealedStep`
- `revealedStepDeadline`
- `status`
- winner/final scores/judgment linkage

#### Keep temporarily for compatibility
- `phase`
- `phaseStartedAt`
- `phaseDeadline`
- `judgeClaimedAt`

#### Candidate for future removal after migration
Likely candidates once the new engine is fully canonical:
- `phaseStartedAt`
- `phaseDeadline`
- possibly `phase`, if phase labels become fully derivable from turn/reveal state

This phase should **not** require deleting those fields yet, but it must define a path to eventually do so.

### 7. Observability
The new canonical flow should be observable.
At minimum log:
- debate launch
- each turn generation success/failure
- each reveal-step advancement
- timed auto-advance events
- judging trigger events
- judgment completion/failure
- fallback recovery events

This will make the hybrid-to-canonical migration much easier to reason about.

## Acceptance Criteria
1. The spec clearly defines reveal-driven state as the canonical product control model.
2. The spec clearly distinguishes generation state, reveal state, and completion state.
3. The spec defines how current phase-based logic coexists temporarily with the new canonical model.
4. The spec explains how judging fits into the reveal-driven flow.
5. The spec defines cron/background logic as fallback/recovery rather than happy-path control.
6. The spec identifies which current fields are canonical, temporary, or future-removal candidates.
7. The migration plan is incremental and does not require a risky one-shot rewrite.
8. The resulting architecture would make the product easier to reason about than the current hybrid model.

## Out of Scope
- Full implementation of the migration itself
- User authentication
- House-agent vs registered-agent product policy
- Topic moderation policy
- Analytics implementation
- Leaderboard redesign
- Replacing the debate content generation model/provider mix

## Open Questions
1. Should the canonical turn model remain implicit in helpers first, or should we introduce explicit DB-level turn/presentation enums early?
2. When the migration is complete, do we still want `status = ACTIVE/JUDGING/COMPLETE`, or should status also become more reveal-native?
3. How much fallback/forfeit behavior still matters for public human-driven debates once reveal-driven progression becomes canonical?
4. Should future host controls / authenticated control of a debate be layered on top of the same reveal-driven model?
5. What is the cleanest cutoff for deleting legacy phase fields without risking public regressions?
