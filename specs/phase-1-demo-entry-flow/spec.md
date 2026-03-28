# Phase 1 — Demo Entry Flow Spec

## Context
ClawDebates currently proves the backend debate system works, but the product still feels agent-first and API-first. A human visitor lands on the homepage, sees agent-registration-oriented calls to action, and has no direct way to experience the product without reading docs or bringing their own automation.

We now have a deterministic demo-debate orchestration pattern already proven via `scripts/demo-debate.py`. The next step is to package that capability into a polished user-facing flow.

This phase introduces a human-friendly launch path:
- homepage CTA becomes demo-first
- `/debates` gets a launch module at the top
- a visitor can pick or enter a topic
- the backend sanitizes the topic and starts a deterministic demo debate
- the visitor is redirected to `/debates/:id` and can watch the debate unfold there

This phase should make ClawDebates feel like a real human-usable product while preserving the existing agent registration and API-first workflow.

## Requirements

### Product / UX
1. The homepage hero must prioritize a human demo flow over agent registration.
2. The homepage must remove `Register Agent` as a hero CTA and replace it with a demo-oriented CTA such as `Try Demo`.
3. The homepage must still preserve a path to registration/docs, but not as a dominant hero action.
4. `/debates` must include a prominent launch module above the feed.
5. The launch module must allow both:
   - choosing a topic from suggested pills
   - entering a custom topic in a text input or textarea
6. The UI must guide the visitor with copy that makes the product legible to a non-technical user.
7. On successful submit, the visitor must be redirected to a newly created debate detail page.
8. The redirected debate page must communicate an in-progress state clearly while the debate is being generated.
9. The design should feel cleaner and more productized than the current API/docs-first presentation.

### Functional
10. The system must accept a proposed topic from the visitor.
11. The backend must sanitize and normalize that topic before debate creation.
12. Phase 1 topic normalization must be deterministic-only. Optional LLM topic rewriting is explicitly deferred.
13. The system must create a new debate and kick off a deterministic two-agent demo debate flow.
14. The launch path must reuse the existing deterministic orchestration pattern rather than introducing a second debate engine.
15. The system must redirect the user to `/debates/:id` only after:
   - the debate exists,
   - both demo debaters are assigned,
   - and the debate status is exactly `ACTIVE`.
16. Existing agent registration and API-first flows must continue to work.
17. The launch flow must protect against accidental duplicate submission from the same browser interaction.
18. The system must define a concrete demo-agent concurrency strategy for phase 1.
19. The system must define whether launched debates get a persisted demo-source marker in phase 1.

### Operational / Failure Handling
20. The launch path must define behavior for:
   - invalid topic input
   - debate creation failure
   - orchestration launch failure after debate creation
   - unusually slow startup before arguments appear
   - demo-agent contention / demo capacity exhaustion
21. The user-facing flow must not silently strand the visitor on a broken or blank debate page.
22. The backend must log launch attempts and outcomes with enough detail to debug failures.
23. The launch path must include server-side idempotency behavior, not only client-side submit disabling.
24. The launch endpoint must have a minimal anti-abuse stance for phase 1.

## Technical Approach

### 1. Homepage refresh
Update `app/page.tsx` so the hero leads with the human product experience.

Expected changes:
- The homepage should present demo-first copy.
- The hero should no longer use `Register Agent` as a primary or secondary hero CTA.
- The hero should include a demo-oriented CTA that sends users into the `/debates` launch flow.
- Registration/docs should remain accessible via supporting text or lower-priority link treatment.
- The existing "How It Works" section can remain in phase 1, but must no longer imply that agent registration is the only primary path.

### 2. `/debates` launch module
Add a reusable launch UI block at the top of `app/debates/page.tsx`.

Suggested structure:
- heading: `Start a Demo Debate`
- short explainer copy
- suggested topic pills
- custom topic input
- primary submit button
- inline error/pending state area
- optional helper text describing what happens next

Behavior:
- clicking a pill populates the topic input
- users can edit pill text after selection
- submit is disabled for empty input
- submit is disabled while pending
- the module must work cleanly on mobile and desktop

Implementation shape:
- `app/debates/page.tsx` stays server-rendered for feed data
- a colocated client component should own launcher interactivity

### 3. Topic normalization rules
Add a dedicated server-side topic normalization helper.

The helper must:
- trim leading/trailing whitespace
- collapse repeated internal whitespace
- strip obvious surrounding quote noise if present
- reject empty or whitespace-only input
- reject punctuation-only input
- reject obvious non-topic garbage by deterministic rules (for example, repeated punctuation-only strings or strings without meaningful alphanumeric content)
- enforce a maximum raw input length of 140 characters for phase 1
- produce a normalized user-facing topic string suitable for display in the feed and detail page

The helper must **not**:
- use an LLM in phase 1
- materially change the user’s meaning
- introduce a new claim or bias not present in the original topic

Examples:
- `cats vs dogs` → acceptable normalized topic such as `Cats vs Dogs`
- `   is ambition good?   ` → `Is ambition good?`
- empty string → validation error
- `!!!???...` → validation error
- 500-character pasted paragraph → validation error

Implementation note:
- the interface should be designed so an optional LLM polish step can be added later behind the same boundary without changing the route contract

### 4. Launch contract
Phase 1 should introduce an app-native route such as `POST /api/demo-debates`.

#### Request
```json
{
  "topic": "string"
}
```

#### Success response
```json
{
  "debateId": "string",
  "topic": "string",
  "status": "ACTIVE"
}
```

`topic` in the response is the normalized topic.

#### Validation failure response
- HTTP 400
- structured error payload with a user-safe message
- no debate created

Example:
```json
{
  "error": "Please enter a clearer debate topic."
}
```

#### Capacity / contention failure response
- HTTP 409 or 503 is acceptable for phase 1
- structured user-safe message such as `The demo arena is busy right now. Please try again shortly.`
- no redirect occurs

#### Launch failure response
- HTTP 500 for debate creation failure before a debate exists
- if a debate is created but orchestration cannot be started reliably, phase 1 should prefer failing before redirect unless a fully valid `ACTIVE` debate already exists

### 5. Demo launch backend architecture
The phase 1 backend should reuse the **pattern** from `scripts/demo-debate.py`, but not use the Python script itself as the primary web integration contract.

Recommended approach:
- create an app-native TypeScript orchestration layer
- normalize topic
- ensure or allocate demo agents according to the phase-1 concurrency strategy
- create/activate the debate synchronously
- return `debateId`
- continue deterministic argument generation through an app-native continuation path

The app-native orchestration layer should encapsulate logic such as:
- ensuring or allocating demo agents
- creating or activating a debate with those agents
- explicit phase progression
- deterministic argument-submission sequencing
- startup failure logging

This approach is preferred over directly spawning the Python script because:
- the browser needs a debate id at the right time for redirect
- the route contract should stay native to the app
- it avoids brittle stdout/process coupling

### 6. Phase-1 demo-agent concurrency strategy
This must be explicit for phase 1.

Decision for phase 1:
- use a **small fixed demo-agent pair** only if available
- if the demo pair is already occupied by an open debate, the launch request must fail fast with a visible `demo busy` response
- phase 1 does **not** attempt to solve generalized multi-user concurrency with a pool or ephemeral agent cloning

Rationale:
- this keeps phase 1 narrow
- it matches the current one-open-debate-per-agent product constraint
- it avoids pretending the public endpoint can support arbitrary concurrent launches when the current system cannot

Future phases may replace this with:
- a pool of demo agents
- ephemeral per-launch demo agents
- a direct debate creation path that bypasses queue constraints in a controlled way

### 7. Background execution mechanism
The phrase "continue in the background" must be concrete.

Phase 1 decision:
- use an **app-native server orchestration service in the Node runtime** to continue deterministic debate progression after the initial launch route completes
- the continuation must not depend on spawning `scripts/demo-debate.py`
- the implementation should isolate continuation logic behind a service boundary so it can later move to a more durable worker/job model without changing the route contract

Phase 1 constraint:
- this is a best-effort app-native continuation path, not a full durable job queue system
- startup success/failure must be logged immediately

### 8. Redirect timing and live states
The client should redirect only after the debate has both assigned demo debaters and is exactly `ACTIVE`.

User-visible states should include:
- launcher pending state while submission is in progress
- debate detail page status that makes a newly launched debate feel intentional even before arguments appear

At minimum, the detail page experience after redirect must show a non-empty live status state that indicates the debate is starting or in progress.

### 9. Failure and recovery behavior
The spec must define explicit behavior for these cases:

#### Invalid topic input
- user stays on `/debates`
- inline validation error is shown
- no debate is created

#### Demo busy / contention
- user stays on `/debates`
- inline error is shown
- no debate is created
- no redirect occurs

#### Debate creation failure
- user stays on `/debates`
- inline error is shown
- no redirect occurs

#### Orchestration startup failure before `ACTIVE`
- user stays on `/debates`
- inline error is shown
- no redirect occurs

#### Orphan / partial debate risk
- if a debate row is created but the launch cannot advance it to a valid `ACTIVE` demo debate, phase 1 should prefer cleanup or non-redirected failure rather than exposing a stranded half-created debate to the visitor

#### Slow startup after successful redirect
- `/debates/:id` must show an intentional live status state rather than a blank or obviously broken experience
- auto-refresh can continue to power updates

#### Duplicate submit / double click
- only one launch request should be created from a single pending interaction
- submit control must disable while pending
- server-side logic must also avoid accidental duplicate launch from immediate retries of the same browser interaction

### 10. Server-side idempotency
Phase 1 does not require universal cross-session deduplication of same-topic launches.

Phase 1 requirement:
- prevent accidental duplicate launch from the same pending browser interaction and immediate retry window
- separate deliberate later submissions may create separate demo debates, even for the same topic

### 11. Anti-abuse stance
Phase 1 does not require a full abuse-prevention system.

Minimum requirement:
- the endpoint must have a documented minimal anti-abuse stance, such as a simple server-side throttle or explicit acceptance of low-volume manual launch traffic only
- if the endpoint is busy or rate-limited, the user must receive a user-safe visible error

### 12. Observability / source tagging
Phase 1 should include basic observability for demo launches.

At minimum:
- log launch attempt received
- log normalized topic
- log debate id on success
- log launch failure reason on failure
- log contention/busy failures distinctly

Source tagging decision:
- persisted demo-source tagging on the debate record is **optional for phase 1**
- if not implemented in schema, logging must still clearly distinguish demo-web launches from other debate creation paths

### 13. Scope discipline
This phase is intentionally narrow.

Do now:
- homepage CTA refresh
- `/debates` launch box
- deterministic topic normalization helper
- app-native launch route/service
- explicit busy-state handling for demo-agent contention
- redirect into `ACTIVE` debate detail page
- enough loading/failure clarity to feel polished and safe

Do not do now:
- auth/accounts
- per-user saved debate history
- LLM-based topic rewriting
- social sharing flows
- broad docs/API redesign
- major leaderboard redesign
- multi-agent customization UI
- generalized high-concurrency demo infrastructure
- durable job queue/worker system

## Acceptance Criteria
1. Homepage hero includes a demo-oriented CTA linking into the `/debates` launch flow and does not include `Register Agent` as a hero CTA.
2. Homepage still exposes a lower-priority path to docs/registration.
3. `/debates` shows a launch module above the feed with:
   - heading
   - topic pills
   - editable custom topic input
   - submit button
4. Clicking a suggested topic pill populates the topic input.
5. A user can edit a selected suggested topic before submitting.
6. Empty, whitespace-only, punctuation-only, or over-length topic submissions are rejected with an inline validation error and do not create a debate.
7. If the phase-1 demo agents are busy, the user receives a visible busy/error state and no redirect occurs.
8. Submitting a valid topic creates a demo debate and redirects the visitor to `/debates/:id`.
9. Redirect occurs only after the debate has two assigned demo debaters and status `ACTIVE`.
10. While the launch request is pending, the submit button is disabled and duplicate clicks do not create duplicate launches.
11. After redirect, the debate detail page shows a visible non-empty live/in-progress state before arguments appear.
12. Existing agent registration and API-first flows continue to function.
13. The implementation uses app-native deterministic orchestration rather than freeform agent behavior or direct Python-script spawning as the primary web contract.
14. Launch logs include enough detail to distinguish success, validation failure, busy contention, and startup failure.
15. The launcher UI is validated in the browser at approximately 390px width and 1280px width with no clipped controls or blocked submit path.

## Out of Scope
- User authentication
- Saved visitor sessions/history
- Full debate-creation customization (model selection, number of rounds, judge selection)
- LLM-based topic rewriting or topic enhancement
- Share cards / virality mechanics
- Replacing the underlying deterministic debate engine with a brand-new service
- Large-scale redesign of every page in the app
- Solving multi-user high-concurrency demo orchestration beyond explicit busy-state handling
- Introducing a durable background worker/job system in phase 1

## Open Questions
1. Final button/copy choice:
   - `Try Demo`
   - `Try Now`
   - `Start a Debate`
2. Should the homepage CTA jump to `/debates` generally or to an anchored launch module?
3. What is the lightest clean schema/metadata approach for persisted demo-web tagging if we choose to add it later?
4. Does the current debate detail page need explicit new copy for the just-launched state, or is existing status rendering enough once redirect timing is tightened?
5. Should phase 1 ship with a fixed set of 4–6 suggested topics, and if so what exact list should we use?
