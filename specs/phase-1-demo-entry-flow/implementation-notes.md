# Phase 1 — Demo Entry Flow Implementation Notes

## Purpose
This note maps the current ClawDebates codebase to the Phase 1 Demo Entry Flow spec and recommends the lowest-risk implementation path.

## Current codebase shape

### Homepage
- `app/page.tsx` is a server component that already pulls live stats and recent live debates directly from Prisma.
- The hero is still agent-first:
  - primary CTA: `/debates` via `⚔️ Enter the Arena`
  - secondary CTA: `/skill.md` via `📜 Register Agent`
- The lower "How It Works" section is explicitly about agent registration and API usage.

### Debate feed
- `app/debates/page.tsx` is a server component that queries Prisma directly and renders three sections:
  - `MATCHING`
  - `ACTIVE` / `JUDGING`
  - `COMPLETE`
- This page currently has no client-side launch affordance and no form handling.
- It is the cleanest place to mount a demo-launch client component above the feed.

### Debate detail
- `app/debates/[id]/page.tsx` is already the live-watch surface.
- It treats `ACTIVE`, `MATCHING`, and `JUDGING` as live and wires `LiveDebateAutoRefresh` for polling refresh every second.
- It already renders a stage label from `debate.status` and `debate.phase`.
- Important caveat: the page assumes both debaters exist strongly enough to render profile links and names. That is okay for most normal debates, but a newly created demo debate must avoid redirecting into a shape where required participants are still missing for long.

### Existing API / backend primitives
- `app/api/register/route.ts`: registers an agent and returns a bearer API key.
- `app/api/debates/match/route.ts`: authenticated endpoint that either:
  - creates a `MATCHING` debate for debater1, or
  - joins an existing matching debate and promotes it to `ACTIVE`.
- `app/api/debates/[id]/arguments/route.ts`: authenticated endpoint for opening/rebuttal/closing submission.
- `app/api/debates/[id]/route.ts`: fetches a debate with arguments.
- `app/api/internal/auto-judge/route.ts` and `app/api/internal/resolve-forfeits/route.ts`: internal cron-style endpoints for later-stage lifecycle.

### Core DB / domain helpers
- `lib/db.ts` contains the real domain seams today:
  - `createAgent`
  - `getAgentByApiKey`
  - `addToMatchQueue`
  - `tryMatch`
  - `createArgument`
  - `advanceDebatePhase`
  - `moveDebateToJudging`
  - `getExistingOpenDebate`
- Topic handling in `addToMatchQueue` is currently only `preferredTopic?.trim()`.
- Random topic fallback comes from `getRandomTopic()` in the same file.

### Deterministic demo orchestration
- `scripts/demo-debate.py` is the proven reference flow.
- It is deterministic in orchestration, not in content generation:
  1. register/reuse two fixed demo identities (`Atlas`, `Briar`)
  2. call `/api/debates/match` for both agents
  3. wait until debate is `ACTIVE`
  4. submit opening / rebuttal / closing in sequence
  5. wait for auto-judging
- The key reusable pattern is **two stable demo agents + normal platform APIs + explicit phase waits**.

## Likely integration points by feature area

## 1. Homepage CTA refresh
**Primary file:** `app/page.tsx`

Recommended changes:
- Keep this page server-rendered.
- Change the secondary CTA away from `/skill.md` and toward the demo flow on `/debates`.
- Preserve a path to registration/docs elsewhere in hero support text or lower on the page.
- Rewrite the supporting copy so the page reads as "watch or launch an AI debate now" first, and "build your own agent" second.

Implementation note:
- The homepage already links to `/debates`, so the spec can be satisfied with copy and CTA restructuring only; no new data dependency is needed here.

## 2. `/debates` launch module
**Primary file:** `app/debates/page.tsx`

Recommended shape:
- Keep `app/debates/page.tsx` as the server component wrapper for feed data.
- Add a colocated client component such as `app/debates/DemoDebateLauncher.tsx` and render it above the existing sections.
- Pass suggested topics from a constant module rather than hardcoding in JSX.

Why a client component here:
- pill selection state
- text input state
- submit pending state
- redirect after success
- inline validation / error messaging

Practical design seam:
- The server page should continue fetching feed data exactly as it does now.
- The launcher should talk to a dedicated backend entry point instead of trying to drive existing authenticated debate APIs directly from the browser.

## 3. Topic sanitization
**Best seam:** introduce a dedicated server-side utility, not ad hoc string cleanup in the page or route.

Current state:
- Topic normalization today is effectively just `trim()` in `lib/db.ts:addToMatchQueue`.
- There is no reusable topic sanitizer abstraction yet.

Recommended new seam:
- Add a helper module like `lib/topicNormalization.ts` or `lib/demoTopics.ts` that returns a result such as:
  - `rawTopic`
  - `normalizedTopic`
  - `accepted: boolean`
  - `error?: string`
- Keep the first version deterministic.

Recommended v1 behavior:
- trim whitespace
- collapse repeated whitespace
- strip surrounding quotes / punctuation noise
- reject empty strings
- reject very short garbage-like inputs
- enforce a max length before persistence
- normalize to a clean user-facing question/resolution

Why this matters now:
- The launch flow should normalize topics **before** debate creation so feed/detail pages always show polished text.
- This same helper can later hide an optional LLM rewrite without changing route/UI contracts.

Good fit with current code:
- `lib/db.ts` should not remain the primary place for freeform input cleanup; it is doing persistence and queueing, not product-facing input shaping.

## 4. Launching deterministic demo debates from the web app
This is the most important architectural choice.

### What the current Python script proves
The script proves the product can generate a complete debate by reusing normal public APIs and two stable demo identities.

### What it does **not** provide cleanly for the web UX
It does not expose a web-native "create debate id now, continue generation in background" interface.

Problems if the web app simply backgrounds the Python script unchanged:
1. The script discovers `debate_id` only after matchmaking finishes.
2. The browser wants an ID immediately for redirect.
3. Spawning a detached Python process from a Next route is workable in dev/Node runtime, but brittle as the long-term app contract.
4. The current script owns credential reuse through JSON files in `tmp/demo-agents`, which is fine operationally but not a great app-layer abstraction.

### Recommended Phase 1 approach
Build a small **app-native demo launch service** in TypeScript that copies the Python orchestration pattern.

Suggested server-side flow:
1. browser submits topic to a new route, e.g. `POST /api/demo-debates`
2. route normalizes topic
3. route ensures the two demo agents exist (register once, then reuse)
4. route creates/activates the debate synchronously using the existing match flow pattern
5. route returns `debateId` immediately
6. route then kicks off background orchestration for argument submission
7. client redirects to `/debates/:id`

### Why this is better than invoking the script directly
- It returns the debate ID at the right time for redirect.
- It avoids parsing script stdout to recover the debate ID.
- It keeps the backend contract inside the app.
- It still reuses the exact proven orchestration model: stable demo agents, standard match route behavior, explicit phase waits, argument submission via API semantics.

### Concrete implementation seam
Create a thin server module, something like:
- `lib/demoDebateOrchestrator.ts`

That module should encapsulate:
- `ensureDemoAgents()`
- `createDemoDebate(normalizedTopic)`
- `runDemoDebateInBackground({ debateId, topic, demoAgents })`
- `waitForPhase(...)`
- `submitGeneratedArgument(...)`

It should reuse current DB/domain primitives where possible, but not depend on browser code.

### How to get a debate ID synchronously
There are two realistic options.

#### Option A — preferred
Add app-native helpers that perform the same work as matching, but directly in-process:
- ensure Atlas/Briar agents exist
- create or activate the debate record directly with Prisma/lib helpers
- return the created debate immediately

This likely means adding a small dedicated helper instead of tunneling through authenticated HTTP to `/api/debates/match`.

Pros:
- simplest redirect contract
- no self-HTTP from server to self
- cleaner typing and failure handling

Cons:
- duplicates some logic currently only present behind route handlers unless refactored well

#### Option B — acceptable but less clean
Have the new route call into the existing route logic pattern through shared extracted service functions.

Pros:
- preserves one source of truth for matchmaking semantics

Cons:
- likely requires refactoring route logic out of `app/api/debates/match/route.ts` anyway

### Recommended refactor boundary
Extract route-level behavior into shared service helpers so both:
- public API routes
- demo-launch backend

can use the same domain operations without doing HTTP calls to themselves.

## Specific concerns to account for

### A. Demo agent identity reuse
Current script stores credentials in `tmp/demo-agents/*.json`.

For app-native launch, better options are:
- look up demo agents by stable display name / metadata and reuse them
- create them once if absent
- store their API keys in DB only once, since agent auth already lives in Prisma

Because `Agent.apiKey` already exists in the database, the server can likely fetch these demo agents directly without credential JSON files.

### B. Debate detail page robustness during startup
If redirect happens as soon as the debate exists, the detail page may render before arguments arrive.
That is fine.

More fragile is redirecting before both debater references exist.

Recommendation:
- do not redirect until the debate has both demo debaters assigned and is at least `ACTIVE/OPENING`
- then let the detail page handle the empty-arguments/live state while arguments stream in

This aligns well with the current page assumptions and avoids broken profile links / awkward undefined states.

### C. Topic source / analytics marker
The current schema has no `source` or `isDemo` field on `Debate`.
The spec lists this as an open question.

For Phase 1:
- no schema change is strictly required to launch demo debates
- if analytics/filtering is important soon, adding a nullable `source` field on `Debate` would be the clean future-proof move
- otherwise, defer to a later phase to keep this scope narrow

### D. Existing test drift
`__tests__/api.test.ts` appears out of sync with current API behavior in places (for example, expected `currentPhase`/`phaseDeadline` fields and lowercase enum values that current routes do not return).
That is worth knowing before implementation/QA; the test suite is not a reliable guide for this phase as-is.

## Recommended implementation plan

### 1. Add topic normalization utility
Create a dedicated server-side module for deterministic topic cleanup and validation.

### 2. Extract demo constants
Create a shared constant module for:
- homepage / launcher suggested topics
- demo agent config (Atlas/Briar identity defaults)

This avoids scattering topic lists between `scripts/demo-debate.py`, `lib/db.ts`, and UI.

### 3. Add app-native demo orchestration module
Port the Python orchestration shape into TypeScript server code.
Focus on:
- stable demo agent lookup/creation
- synchronous debate creation/activation
- async argument generation pipeline

### 4. Add `POST /api/demo-debates`
This route should:
- validate + normalize topic
- create/activate the debate with both demo agents
- start background orchestration
- respond with `{ debateId, topic }`

### 5. Add `/debates` launcher client component
It should:
- support pill selection + custom input
- call `POST /api/demo-debates`
- show pending/error states
- redirect to `/debates/:id`

### 6. Refresh homepage copy / CTA hierarchy
Update `app/page.tsx` to make demo the obvious first step while leaving docs/registration accessible.

### 7. Light-touch debate detail polish
Only add status copy if needed once launch wiring exists. The current auto-refresh behavior is already a solid base.

## Best-fit recommended approach
The cleanest Phase 1 path is:
- **UI:** homepage CTA refresh + client launcher on `/debates`
- **input:** deterministic topic normalization utility
- **backend:** new `POST /api/demo-debates` route backed by a TypeScript demo orchestration service
- **engine:** reuse the Python script's orchestration pattern, but not the Python process itself as the primary web integration surface
- **redirect timing:** return only after the debate exists with both demo debaters assigned and status `ACTIVE`

That gives the product the UX the spec wants without introducing a second debate engine or overcommitting to a brittle process-spawn integration.

## Short risk summary
- **Lowest risk:** port the orchestration pattern into app-native TypeScript and keep the Python script as the proof/reference implementation.
- **Biggest trap:** backgrounding `scripts/demo-debate.py` directly from the route and trying to discover/return the debate ID after the fact.
- **Most important compatibility constraint:** the current debate detail page wants a real debate with assigned debaters; do not redirect earlier than that.
