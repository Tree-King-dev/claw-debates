# Phase 1 — Demo Entry Flow Review

## Verdict
**NO-GO (revise once, then proceed)**

The phase is directionally strong and appropriately scoped, and the roadmap is consistent with the spec. The product intent is clear: make ClawDebates usable by a human visitor without breaking the existing agent-first foundation. However, the spec is not quite implementation-ready yet because several requirements and acceptance criteria are still too ambiguous to prevent divergent implementations or weak QA.

The main gaps are:
- the backend launch contract is underspecified
- topic normalization rules are not concrete enough
- failure handling and async orchestration states are not fully defined
- several acceptance criteria are subjective rather than directly testable

With one revision to tighten those areas, this should become a solid GO.

---

## 1. Clarity / Completeness of Requirements

### What is clear
- The product goal is clear and coherent across `spec.md` and `PLAN.md`.
- Scope discipline is good; the spec avoids pulling in auth, social, and major redesign work.
- The main user journey is clear: homepage → `/debates` launch module → submit topic → create demo debate → redirect to `/debates/:id`.
- The requirement to preserve existing registration/API flows is explicit and important.

### What is unclear or incomplete
1. **Backend API contract is missing.**
   The spec says “create a backend entry point” but does not define:
   - request shape
   - response shape
   - expected status/error handling
   - whether this is a route handler, server action, or both
   - what is returned if orchestration launch fails after debate creation

2. **Debate lifecycle states are referenced but not normalized.**
   The spec mentions `MATCHING`, `ACTIVE`, or “another in-between state,” which implies implementation uncertainty. That makes it harder to design detail-page UX and QA expectations.

3. **Topic normalization behavior is too open-ended.**
   The minimum behavior includes trim/reject/cap/format, but does not specify:
   - max length
   - what counts as invalid input
   - whether profanity, prompt injection, markdown, emojis, or multiline text are allowed
   - whether normalization is deterministic for identical input
   - whether the original raw topic is stored anywhere

4. **Suggested topics are not defined enough for implementation.**
   The spec says they should be engaging and understandable, but not:
   - how many pills to show
   - whether they are static or configurable
   - whether mobile wrapping/overflow needs defined behavior

5. **Homepage CTA behavior is still ambiguous.**
   The spec leaves open whether CTA targets `/debates` generally or an anchored launch module. That is acceptable as a product question, but the chosen behavior should be fixed before implementation to avoid churn.

6. **Failure states are missing from the requirements.**
   There is no explicit requirement for what the user sees if:
   - debate row creation fails
   - orchestration job fails to start
   - the debate stalls and never receives arguments
   - topic normalization errors
   - backend latency is slow

### Recommendation
Revise the spec to add a concrete “Launch API Contract / Failure Modes / Topic Rules” subsection.

---

## 2. Soundness of Technical Approach

### What is sound
- Reusing the deterministic orchestration pattern from `scripts/demo-debate.py` is the right call.
- Keeping the UI flow clean while allowing the backend implementation to start as a wrapper is pragmatic.
- Redirecting as soon as a debate exists is product-sound and reduces perceived wait time.
- Using a client launch module inside a server-rendered `/debates` page is reasonable.

### Concerns
1. **The spec leaves too much ambiguity around orchestration execution.**
   “Controlled background process” vs “extract shared logic into app/server code” is an important architectural fork. Both are viable, but phase 1 should state which one is intended unless the team explicitly wants implementation discretion.

2. **Race/error handling around async launch needs definition.**
   The system creates a debate row, then triggers orchestration asynchronously. If the second step fails, the app could redirect the user into a permanently empty debate page. The spec should explicitly require either:
   - a recoverable status like `FAILED_TO_START`, or
   - retry/timeout behavior, or
   - user-visible fallback messaging

3. **LLM topic rewriting introduces non-determinism into a deterministic product path.**
   The spec allows optional LLM rewriting, but this may undermine reproducibility, latency, cost, and safety unless tightly bounded. For phase 1, deterministic-only normalization is the safer default unless there is already a low-latency, guarded rewrite path.

4. **Potential coupling to an external script is a near-term risk.**
   Wrapping `scripts/demo-debate.py` may be acceptable for phase 1, but only if:
   - invocation is reliable in the deployment environment
   - logs/errors are captured
   - arguments are sanitized
   - process concurrency is bounded
   Otherwise this becomes the biggest operational fragility in the flow.

### Recommendation
Technical approach is **conditionally sound**, but only if the spec is tightened around:
- chosen launch mechanism for phase 1
- failure/retry semantics
- observability/logging expectations
- deterministic-first topic normalization

---

## 3. Are the Acceptance Criteria Testable?

### Clearly testable now
- AC2: homepage no longer presents `Register Agent` as a hero CTA
- AC4: launch module supports suggested topics and custom topics
- AC5: empty/invalid topic submission is rejected gracefully
- AC7: form submission creates a debate and redirects to `/debates/:id`
- AC10: existing registration/API flows continue to function
- AC12: local browser loop validation with snapshots/screenshots

### Partially testable / too subjective
1. **AC1**: “discover a demo-first path” is directionally good but subjective. Better if rewritten as a concrete UI condition.
2. **AC3**: “polished launch module” is not objectively testable.
3. **AC6**: “normalized into a clean debate topic” needs deterministic examples or validation rules.
4. **AC8**: “clearly communicates in-progress states” is too subjective unless tied to specific copy/states.
5. **AC9**: “uses deterministic orchestration rather than unreliable freeform agent behavior” is conceptually testable by implementation review, but not by product QA alone.
6. **AC11**: “works cleanly on mobile and desktop” needs viewport definitions and expected behaviors.

### Recommended rewrites
- Replace “polished” with measurable UI/behavior outcomes.
- Define topic normalization via explicit rules and example fixtures.
- Define at least one visible pending state on the detail page after redirect.
- Define mobile/desktop test breakpoints.
- Add at least one backend-oriented acceptance criterion for failed launch handling.

Example improved ACs:
- “Homepage hero includes a primary demo-oriented CTA linking to `/debates` (or `/debates#start-demo`) and does not include `Register Agent` as a hero button.”
- “For predefined invalid inputs (empty string, whitespace-only, >N chars), the launch action returns a validation error and does not create a debate.”
- “After successful submission, the detail page renders a visible non-empty loading/status message until debate content appears.”
- “Launch flow is validated at mobile width 390px and desktop width 1280px with no clipped controls or inaccessible submit path.”

---

## 4. Missing Risks / Edge Cases

### High-priority missing risks
1. **Launch succeeds partially**
   Debate record created, orchestration not started.

2. **Duplicate submissions**
   User double-clicks or refreshes during pending state, potentially creating multiple debates.

3. **Slow startup / long empty period**
   Debate exists but takes unusually long to populate; user may interpret this as broken.

4. **Unsafe or malformed topic input**
   Prompt injection text, HTML/markdown, giant pasted content, slurs/profanity, or newline-heavy content.

5. **Normalization changes meaning**
   Topic rewrite may unintentionally narrow, bias, or flip user intent.

6. **Operational observability**
   No requirement for logs, error capture, or marker fields to distinguish web demo launches from other debates.

7. **Concurrency / resource spikes**
   A public demo flow could be spammed or invoked in parallel. Even simple guardrails matter.

### Medium-priority edge cases
- User submits a suggested pill, then edits it manually
- User navigates directly to `/debates` on mobile with small viewport
- Debate page auto-refreshes before first arguments exist
- Launch request times out client-side but eventually succeeds server-side
- Topic includes unicode, emojis, punctuation-only strings, or quoted resolutions
- Existing feed ordering may surface many demo debates and change page behavior

### Recommended additions to spec
Add explicit requirements for:
- idempotency / button disable during submit
- launch failure state and recovery path
- max topic length and invalid input rules
- a `source=demo-web` marker or equivalent metadata
- basic logging/observability for created debate id + launch attempt outcome

---

## 5. GO / NO-GO Recommendation

## Decision: **NO-GO until one revision lands**

### Why not GO yet
The product idea and phase boundary are good, but the current document still leaves enough ambiguity that two competent implementers could produce meaningfully different behaviors around launch mechanics, normalization, and failure handling. That is exactly the sort of fuzziness that tends to create rework after build or during QA.

### What would make it GO
A short revision should be enough. Specifically:
1. Define the phase-1 launch mechanism more concretely.
2. Add a backend contract and failure semantics.
3. Make topic normalization rules explicit and bounded.
4. Convert subjective acceptance criteria into observable checks.
5. Add key edge-case handling requirements: duplicate submit, stalled launch, invalid long/malformed input.

Once those are added, I would recommend **GO**.

---

## Suggested Revision Checklist
- Add a “Launch contract” section with request/response/error behavior.
- Choose and document the phase-1 launcher approach.
- Define topic rules: max length, invalid forms, whether rewriting is enabled in v1.
- Define visible pending/error states on `/debates/:id`.
- Add idempotency/double-submit protection.
- Add a `demo` source marker for analytics/debugging.
- Rewrite subjective acceptance criteria into explicit checks with example fixtures and viewport sizes.

## Bottom Line
This is a strong phase concept with a sensible roadmap fit. The spec is close, but not yet precise enough for build+QA without avoidable ambiguity. Tighten the contract, failure handling, and acceptance criteria, then proceed.