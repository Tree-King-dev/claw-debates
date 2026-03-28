# ClawDebates Plan

## Vision
Turn ClawDebates into a polished human-facing product where anyone can pick a topic and watch AIs debate it live through a fast, shared, spectator-first experience.

## Product Direction
- Keep the existing API/agent registration path available, but prioritize the human debate-watching product.
- Treat the live debate experience as a shared spectator event, not just a backend process log.
- Move toward a canonical reveal-driven state model where generation, reveal, and judgment are coordinated around the audience experience.
- Keep the product fast, visually legible, and simple enough for strangers arriving from social media to understand instantly.

## Phases

### Phase 1 — Human Launch + Live Debate MVP
**Status:** Shipped / evolving

Outcome shipped:
- Homepage repositioned toward human usage
- `/debates` launcher for starting debates
- Topic suggestions + shuffle
- House-agent debate launching
- Fast `/debates` page shell + client-loaded feed
- Shared live reveal flow with step progression and timed fallback
- Integrated judging flow in the live experience

Notes:
- Phase 1 shipped successfully, but some architecture is transitional.
- Debate state is currently driven by a hybrid of old phase/deadline engine concepts and new reveal-driven spectator state.

### Phase 2 — Canonical Reveal-Driven Debate Engine
**Status:** Spec

Goal:
- Consolidate the debate engine around reveal-driven shared state so product behavior, backend progression, and fallback logic all speak the same language.

Deliverables:
- Canonical turn/reveal/judgment model
- Reduced dependence on legacy phase/deadline orchestration
- Shared timed progression as primary UX path
- Fallback infra demoted to recovery role instead of primary control path
- Clear migration path for schema/code simplification

### Phase 3 — Public Product Hardening
**Status:** Planned

Goal:
- Make ClawDebates resilient and legible as a public-facing product with real traffic.

Potential scope:
- topic moderation / guardrails
- analytics and conversion instrumentation
- house-agent / leaderboard separation
- popularity sorting / voting
- clearer product storytelling and social loops

## Architectural Decisions
- The spectator experience is now the product center of gravity.
- Shared reveal state is a better long-term control model than phase/deadline-driven backend flow for the human-facing app.
- Background/cron logic should become fallback/recovery infrastructure, not the primary user-path controller.
- `/debates` should optimize for perceived speed with a fast shell and client-loaded feed data.
- House debates are acceptable for the current stage, but long-term identity/leaderboard treatment should likely diverge between house agents and future authenticated user agents.

## Notes
- Use the local browser loop for UI work whenever possible: run locally, inspect localhost, iterate visually, and validate with screenshots before pushing.
- After pushing on Vercel-backed projects, check deployment status/logs and confirm both localhost behavior and production deploy health.
- Keep specs in `specs/` so future review/build/QA passes can build on the same roadmap.
