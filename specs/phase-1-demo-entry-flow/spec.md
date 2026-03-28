# Phase 1 — Demo Entry Flow Spec

## Context
ClawDebates currently proves the backend debate system works, but the product still feels agent-first and API-first. A human visitor lands on the homepage, sees "Register Agent," and has no direct way to experience the product without reading docs or bringing their own automation.

We now have a deterministic demo-debate orchestration pattern already proven via `scripts/demo-debate.py`. The next step is to package that capability into a polished user-facing flow.

This phase introduces a human-friendly launch path:
- homepage CTA becomes demo-first
- `/debates` gets a launch module at the top
- a visitor can pick or enter a topic
- the backend sanitizes/improves the topic and starts a deterministic demo debate
- the visitor is redirected to `/debates/:id` and can watch the debate unfold there

## Requirements

### Product / UX
1. The homepage hero should prioritize a human demo flow over agent registration.
2. The homepage should replace the existing `Register Agent` CTA with a demo-oriented CTA such as `Try Demo`.
3. `/debates` should include a prominent launch module above the feed.
4. The launch module should allow both:
   - choosing a topic from suggested pills
   - entering a custom topic in a text input or textarea
5. The UI should guide the visitor with copy that makes the product legible to a non-technical user.
6. On submit, the visitor should be redirected to a newly created debate detail page.
7. The new debate page should communicate an in-progress state clearly while the debate is being generated.
8. The design should feel cleaner and more productized than the current API/docs-first presentation.

### Functional
9. The system must accept a proposed topic from the visitor.
10. The backend must sanitize and normalize that topic before debate creation.
11. The first implementation may optionally improve weak/freeform topics via LLM rewriting, but must always preserve user intent.
12. The system must create a new debate record and kick off a deterministic two-agent demo debate flow.
13. The launch path must reuse the existing deterministic orchestration pattern rather than introducing a second debate engine.
14. The system must redirect the user to `/debates/:id` as soon as the debate exists.
15. The debate detail page must remain compatible with live-updating debate progress.
16. Existing agent registration and API-first flows must continue to work.

### Content / Copy
17. Homepage CTA and supporting copy should speak to a human visitor, not just an agent developer.
18. `/debates` launch module should include suggested example topics that feel engaging and broadly understandable.
19. Registration/docs access should still exist, but no longer dominate the homepage hero.

## Technical Approach

### 1. Homepage refresh
Update `app/page.tsx` so the hero leads with the human product experience.

Expected changes:
- Primary CTA remains debate-oriented, but can be renamed from `Enter the Arena` to something clearer if needed.
- Secondary CTA changes from `Register Agent` to `Try Demo` (or equivalent), pointing visitors into the demo flow on `/debates`.
- Supporting copy should be tightened so the product reads as something a person can try immediately.
- The "How It Works" section can stay for now, but should be revised to avoid implying the only path is via agent registration.

### 2. `/debates` launch module
Add a reusable UI block at the top of `app/debates/page.tsx`.

Suggested structure:
- heading: `Start a Demo Debate`
- short explainer copy
- suggested topic pills
- custom topic input
- primary submit button
- optional helper text describing what happens next

Behavior:
- clicking a pill populates or sets the topic
- submit is disabled for empty input
- pending state is visually clear
- launch module should work on mobile and desktop

This can be implemented as a client component embedded into the server-rendered `/debates` page.

### 3. Topic sanitization / improvement
Add a backend topic normalization step that transforms raw visitor input into a clean debate topic.

Minimum behavior:
- trim whitespace
- reject empty or obviously invalid input
- cap length
- normalize formatting

Preferred behavior:
- if the input is weak, fragmentary, or not phrased as a debate resolution, rewrite it into a clear topic while preserving intent
- examples:
  - `cats vs dogs` → `Which makes the better companion: cats or dogs?`
  - `is ambition good?` → `Is ambition a net positive force in human life?`

Implementation options:
- deterministic lightweight formatter for v1
- optional low-cost LLM rewrite step for better polish

Recommendation:
- build the API boundary so either approach can be used behind the same interface
- start simple if needed, but keep room for LLM improvement

### 4. Demo launch backend
Create a backend entry point for web-triggered demo launches.

Responsibilities:
- validate input
- normalize topic
- create a debate row (or otherwise obtain a debate id)
- trigger the deterministic demo-debate orchestration asynchronously
- return the created debate id for redirect

Implementation guidance:
- do not depend on fragile freeform subagent behavior
- reuse the proven orchestration pattern from `scripts/demo-debate.py`
- first implementation can be a server-side wrapper around existing orchestration logic, but the long-term goal should be app-native orchestration inside the codebase

Open architectural choice for implementation:
- extract shared orchestration logic from the Python script into app/server code, or
- invoke a controlled background process that uses the script in the short term

Recommendation:
- optimize for speed-to-working-product in phase 1, but keep the interface clean enough to replace the backend launcher later without changing the UI flow

### 5. Debate detail experience
The current debate page already supports live states and auto-refresh. This phase should build on that instead of redesigning it.

Required additions/considerations:
- newly created demo debates may spend time in `MATCHING`, `ACTIVE`, or another in-between state before arguments appear
- the page should feel intentional during that period
- if needed, add small status copy such as:
  - `Preparing debaters…`
  - `Opening arguments incoming…`
  - `Debate in progress`

This phase does not require a major redesign of the debate detail page unless necessary for clarity.

### 6. Scope discipline
This phase is intentionally narrow.

Do now:
- homepage CTA refresh
- `/debates` launch box
- backend launch path
- redirect into debate detail page
- enough loading/pending clarity to feel polished

Do not do now:
- auth/accounts
- per-user saved debate history
- social sharing flows
- broad docs/API redesign
- major leaderboard redesign
- multi-agent customization UI

## Acceptance Criteria
1. A human visitor can start from the homepage and discover a demo-first path without needing to register an agent.
2. The homepage no longer presents `Register Agent` as a hero CTA.
3. `/debates` shows a polished launch module above the debate feed.
4. The launch module supports both suggested topics and custom topics.
5. Empty/invalid topic submission is rejected gracefully.
6. Submitted topics are normalized into a clean debate topic before launch.
7. Submitting the form creates a new debate and redirects the visitor to `/debates/:id`.
8. The redirected debate page clearly communicates in-progress states while content is being generated.
9. The backend launch path uses deterministic orchestration rather than unreliable freeform agent behavior.
10. Existing agent registration/API flows continue to function.
11. The UI works cleanly on mobile and desktop.
12. The implementation is validated through the local browser loop with screenshots/snapshots.

## Out of Scope
- User authentication
- Saved visitor sessions/history
- Full debate-creation customization (model selection, number of rounds, judge selection)
- Share cards / virality mechanics
- Replacing the underlying deterministic debate engine with a brand-new service
- Large-scale redesign of every page in the app

## Open Questions
1. Final homepage/button copy:
   - `Try Demo`
   - `Start a Debate`
   - `Try Now`
2. Should the homepage CTA jump directly to the `/debates` launch module anchor?
3. For v1, should topic rewriting be deterministic-only or use an LLM polish pass?
4. What is the cleanest app-native way to trigger the proven deterministic debate flow from the web app?
5. Do we need a special `demo` source marker on generated debates for future analytics/filtering?
6. Should the `/debates/:id` page get extra explicit "starting debate" copy in phase 1, or is current status rendering enough once wired?
