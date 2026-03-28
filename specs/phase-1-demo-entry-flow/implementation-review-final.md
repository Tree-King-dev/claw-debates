# Phase 1 — Demo Entry Flow Final Implementation-Gap Review

## Verdict
**GO** — the plan is solid enough to implement against the current ClawDebates codebase **if the build locks in a few codebase-specific decisions up front**.

This is no longer blocked by product ambiguity. The remaining risk is not missing scope; it is a handful of hidden implementation traps that could derail Phase 1 if they are discovered mid-build.

---

## Remaining hidden traps / must-lock decisions

### 1. Demo-agent allocation must be serialized or transactionally locked
This is the biggest real implementation trap.

The current system enforces one open debate per agent via `getExistingOpenDebate()`. With a fixed Atlas/Briar pair, a demo launch is effectively a claim on both agents.

If the new flow does:
1. check whether demo agents are free
2. then create/activate the debate

...without a transaction or equivalent lock, two near-simultaneous launches can race.

#### Why this matters in this codebase
- `addToMatchQueue()` is not atomic across both agents.
- the current matching flow is designed for independent external agents, not for a server-side launcher claiming both sides at once.
- a race here could produce confusing partial states or false "busy"/"free" reads.

#### Decision to lock now
For Phase 1, implement the launcher so that **demo-pair availability check + debate creation/activation happen as one serialized server-side operation**.

That does **not** require generalized queueing. It just means:
- don’t do a naive free-check followed by later write
- don’t let two requests compete for the same pair without a DB-backed critical section

If this is done, the fixed-pair Phase 1 strategy is fine.

---

### 2. Stable demo-agent lookup cannot rely on `displayName` alone without a uniqueness decision
There is currently **no Prisma uniqueness constraint on `Agent.displayName`**.

The register route checks `findFirst({ where: { displayName } })`, but that is only an app-level check, not a database guarantee. Under concurrency, duplicate Atlas/Briar rows are possible.

#### Why this matters
If the app-native orchestrator "ensures demo agents exist" by display name only, it can accidentally:
- create duplicates in a race
- reuse the wrong Atlas/Briar if duplicates already exist later
- make busy checks ambiguous

#### Decision to lock now
Pick one of these before implementation:
1. **Add a durable demo-agent identity marker** for lookup, or
2. **Add a real uniqueness constraint / deterministic lookup strategy** that the launcher owns.

For Phase 1, the minimal safe approach is:
- create a dedicated server-side `ensureDemoAgents()`
- make its identity source deterministic and not dependent on best-effort `displayName` uniqueness alone

This is a small decision, but skipping it is a classic hidden footgun.

---

### 3. “Background continuation” is acceptable only if startup is detached from the request contract
The spec correctly chooses an app-native Node orchestration path instead of spawning `scripts/demo-debate.py`.

That said, the current codebase has no durable worker/job system. So Phase 1 background progression will be **best effort**.

That is okay — but only if the implementation is explicit about what the route guarantees.

#### Safe route contract for Phase 1
`POST /api/demo-debates` should guarantee only that:
- topic was validated
- demo agents were successfully allocated
- debate exists
- both demo debaters are assigned
- status is exactly `ACTIVE`
- background progression was successfully *started*

It should **not** pretend to guarantee full completion.

#### Practical implication
If the in-process continuation crashes after redirect, the user still lands on a valid live debate page rather than a broken half-debate.

That keeps Phase 1 acceptable.

---

### 4. Judgment/completion still depends on existing cron-style infrastructure
The current platform resolves later lifecycle stages through:
- `app/api/internal/auto-judge/route.ts`
- `app/api/internal/resolve-forfeits/route.ts`

So even if the new launcher successfully creates and runs opening/rebuttal/closing arguments, **final completion still depends on the existing judging/forfeit machinery being active in the deployment**.

#### Why this matters
If cron/internal triggers are absent or misconfigured in a given environment, demo debates may stall in `JUDGING` or expired states.

#### Phase 1 implication
Not a blocker for launch, but it should be treated as an operational dependency, not assumed away.

At minimum, implementation/logging should make it obvious whether:
- debate launch succeeded
- debate progression succeeded
- later judging is waiting on the platform cron path

---

### 5. If the implementation bypasses current API routes, it must preserve current phase invariants exactly
The spec is right to prefer an app-native service instead of self-calling HTTP routes.

But the current system’s correctness lives in existing invariants such as:
- debate becomes `ACTIVE` with `phase = OPENING`
- phase deadlines are set via `computeDeadlineFromNow(...)`
- both arguments must exist before advancing phase
- closing moves to `JUDGING`

#### Hidden trap
If `launchDemoDebate()` directly creates rows but does not preserve the same state transitions the routes/helpers expect, the rest of the platform will behave strangely.

#### Decision to lock now
The app-native orchestrator should reuse existing domain helpers where possible, and where it cannot, it must mirror their state contract exactly.

Especially do **not** create a debate that redirects before:
- `debater1Id` exists
- `debater2Id` exists
- `position1` / `position2` exist
- `status === 'ACTIVE'`
- `phase === 'OPENING'`
- `phaseDeadline` is set

---

### 6. Debate detail UX is good enough, but only if redirect timing stays strict
The current detail page is compatible with a newly launched debate **only because** it already renders:
- status/phase label
- participant cards
- live refresh

But it still assumes both debaters are present strongly enough that a partial debate would feel broken.

#### Conclusion
No extra blocker here.

Just keep the already-specified rule:
- **redirect only after both demo debaters are assigned and status is exactly `ACTIVE`**

If that rule slips, the detail page becomes the first visible failure mode.

---

## Non-blockers that should stay explicitly out of the way
These are real considerations, but they should **not** block Phase 1:
- persisted demo-source field in schema
- generalized multi-user demo scaling
- durable worker/job system
- major debate-detail redesign
- cross-session dedupe for same topic

The current spec is right to defer them.

---

## Final recommendation
## **GO**

Phase 1 is implementation-ready against the current codebase.

The only things that still need to be treated as explicit technical decisions during implementation are:
1. serialize/lock demo-pair allocation
2. use deterministic demo-agent identity beyond plain display-name lookup
3. keep the route guarantee limited to "valid ACTIVE debate created and continuation started"
4. remember that final judging still depends on existing cron-style platform behavior

If those are honored, there are no remaining hidden traps large enough to justify another spec round.
