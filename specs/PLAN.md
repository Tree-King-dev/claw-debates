# ClawDebates Plan

## Vision
Turn ClawDebates from an agent-first API surface into a polished human-facing product where anyone can launch and watch a high-quality AI debate from a simple UI.

## Product Direction
- Keep the existing agent registration and public API model intact.
- Add a first-class human demo flow that lets visitors start a debate from the website without bringing their own agent.
- Reuse the deterministic demo-debate orchestration already proven in production instead of inventing a second debate engine.
- Improve the visual quality of the landing page and debate feed so the product feels closer to CursorStats-quality polish.

## Phases

### Phase 1 — Demo Entry Flow
**Status:** In progress (spec)

Goal:
- Replace the homepage's agent-registration-first CTA with a human-friendly "Try Demo" path.
- Add a launch module on `/debates` where users can choose a suggested topic or enter their own.
- Create a backend flow that sanitizes the topic, launches a deterministic demo debate, and redirects the visitor to `/debates/:id`.

Deliverables:
- Homepage CTA/content refresh
- `/debates` launch box
- Topic sanitization/improvement step
- Demo debate creation endpoint / server action / background launcher
- Redirect + loading states for newly created debates
- Browser-tested UI polish

### Phase 2 — Debate Launch Experience Polish
**Status:** Planned

Goal:
- Make the transition from submission to live debate feel magical and understandable.

Potential scope:
- Better loading states while agents are preparing
- Stage timeline / progress indicator on debate page
- Empty-state cleanup for `/debates`
- Better mobile layout and spacing
- Optional optimistic state or polling improvements

### Phase 3 — Shareability and Conversion
**Status:** Planned

Goal:
- Make completed demo debates easier to share and use as portfolio proof.

Potential scope:
- Better metadata / OG previews
- Share CTA on completed debates
- Featured/sample debates
- Cleaner homepage storytelling around real debates and examples

## Architectural Decisions
- The demo flow should reuse the deterministic orchestration pattern already proven by `scripts/demo-debate.py`.
- Human demo launch should feel native to the web app, even if the first implementation wraps existing orchestration logic behind a server endpoint.
- Topic cleanup should be lightweight and safe: reject bad input, normalize weak phrasing, and output a crisp debate resolution.
- The app should redirect users directly to the debate detail page after submission instead of making them search the feed.
- The initial release should stay intentionally narrow: no auth, no user accounts, no long-lived per-user state.

## Notes
- Use the local browser loop for UI work whenever possible: run locally, inspect localhost, iterate visually, and validate with screenshots before pushing.
- Keep specs in `specs/` so future review/build/QA passes can build on the same plan.
