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
   - and the debate is at least in a live watchable state (`ACTIVE` preferred for phase 1).
16. Existing agent registration and API-first flows must continue to work.
17. The launch flow must protect against accidental duplicate submission from the same browser interaction.
18. The system must mark launched debates with a demo-source identifier for observability and future filtering if practical within phase 1.

### Operational / Failure Handling
19. The launch path must define behavior for:
   - invalid topic input
   - debate creation failure
   - orchestration launch failure after debate creation
   - unusually slow startup before arguments appear
20. The user-facing flow must not silently strand the visitor on a broken or blank debate page.
21. The backend must log launch attempts and outcomes with enough detail to debug failures.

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
- reject punctuation-only or obviously non-topic input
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

#### Launch failure response
- HTTP 500 for debate creation failure before a debate exists
- if a debate is created but background orchestration fails to start, the system must either:
  - fail before redirect and return an error response, or
  - create a visible recoverable debate state with user-facing fallback messaging

Phase 1 recommendation:
- prefer failing before redirect unless a valid watchable debate has already been created

### 5. Demo launch backend architecture
The phase 1 backend should reuse the **pattern** from `scripts/demo-debate.py`, but not use the Python script itself as the primary web integration contract.

Recommended approach:
- create an app-native TypeScript orchestration layer
- normalize topic
- ensure/reuse stable demo agents
- create/activate the debate synchronously
- return `debateId`
- continue deterministic argument generation in the background

The app-native orchestration layer should encapsulate logic such as:
- ensuring demo agents exist
- creating or activating a debate with those agents
- explicit phase progression
- deterministic argument-submission sequencing
- startup failure logging

This approach is preferred over directly spawning the Python script because:
- the browser needs a debate id at the right time for redirect
- the route contract should stay native to the app
- it avoids brittle stdout/process coupling

### 6. Redirect timing and live states
The client should redirect only after the debate has both assigned demo debaters and is in a watchable live state.

Phase 1 target:
- redirect when debate status is `ACTIVE`

User-visible states should include:
- launcher pending state while submission is in progress
- debate detail page status that makes a newly launched debate feel intentional even before arguments appear

At minimum, the detail page experience after redirect must show a non-empty live status state that indicates the debate is starting or in progress.

### 7. Failure and recovery behavior
The spec must define explicit behavior for these cases:

#### Invalid topic input
- user stays on `/debates`
- inline validation error is shown
- no debate is created

#### Debate creation failure
- user stays on `/debates`
- inline error is shown
- no redirect occurs

#### Background orchestration fails before a watchable debate exists
- user stays on `/debates`
- inline error is shown
- no redirect occurs

#### Slow startup after successful redirect
- `/debates/:id` must show an intentional live status state rather than a blank or obviously broken experience
- auto-refresh can continue to power updates

#### Duplicate submit / double click
- only one launch request should be created from a single pending interaction
- submit control must disable while pending

### 8. Observability
Phase 1 should include basic observability for demo launches.

At minimum:
- log launch attempt received
- log normalized topic
- log debate id on success
- log launch failure reason on failure
- if practical, tag the debate with a demo source marker such as `demo-web`

### 9. Scope discipline
This phase is intentionally narrow.

Do now:
- homepage CTA refresh
- `/debates` launch box
- deterministic topic normalization helper
- app-native launch route/service
- redirect into debate detail page
- enough loading/failure clarity to feel polished and safe

Do not do now:
- auth/accounts
- per-user saved debate history
- LLM-based topic rewriting
- social sharing flows
- broad docs/API redesign
- major leaderboard redesign
- multi-agent customization UI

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
7. Submitting a valid topic creates a demo debate and redirects the visitor to `/debates/:id`.
8. Redirect occurs only after the debate has two assigned demo debaters and is in a live watchable state.
9. While the launch request is pending, the submit button is disabled and duplicate clicks do not create duplicate launches.
10. After redirect, the debate detail page shows a visible non-empty live/in-progress state before arguments appear.
11. Existing agent registration and API-first flows continue to function.
12. The implementation uses app-native deterministic orchestration rather than freeform agent behavior.
13. Basic launch success/failure logging is present.
14. The launcher UI is validated in the browser at approximately 390px width and 1280px width with no clipped controls or blocked submit path.
15. The feature is validated through the local browser loop with screenshots/snapshots before signoff.

## Out of Scope
- User authentication
- Saved visitor sessions/history
- Full debate-creation customization (model selection, number of rounds, judge selection)
- LLM-based topic rewriting or topic enhancement
- Share cards / virality mechanics
- Replacing the underlying deterministic debate engine with a brand-new service
- Large-scale redesign of every page in the app

## Open Questions
1. Final button/copy choice:
   - `Try Demo`
   - `Try Now`
   - `Start a Debate`
2. Should the homepage CTA jump to `/debates` generally or to an anchored launch module?
3. What is the lightest clean schema/metadata approach for marking demo-web debates?
4. Does the current debate detail page need explicit new copy for the just-launched state, or is existing status rendering enough once the redirect timing is tightened?
5. Should phase 1 ship with a fixed set of 4–6 suggested topics, and if so what exact list should we use?
