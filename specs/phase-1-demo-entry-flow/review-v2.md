# Phase 1 Demo Entry Flow — Review v2

## Verdict
**NO-GO (close, but not implementation-ready yet).**

The revised spec is materially stronger than a vague product brief: scope is tight, the UX goals are legible, and the decision to reuse the deterministic orchestration pattern is directionally correct. However, there are still a few implementation-defining gaps that make the current version risky to build against as written.

The biggest blocker is that the backend design does not yet resolve how demo agents are created/reused safely under concurrent web traffic. In the current codebase, an agent cannot participate in more than one open debate at a time, so blindly reusing a fixed pair of demo agents would serialize or break multiple simultaneous launches. There is also still ambiguity around how background continuation happens in the app runtime after the initial response/redirect boundary.

If those points are clarified, this phase looks very buildable.

---

## 1. Clarity and completeness of requirements

## What is clear
- The product goal is clear: shift the homepage and `/debates` toward a human-first demo flow.
- The launch funnel is clear: choose/enter topic → normalize → create deterministic demo debate → redirect to `/debates/:id`.
- Scope discipline is much better than before. The out-of-scope list is strong and should prevent feature creep.
- The spec clearly preserves existing registration/API flows.
- Failure handling is explicitly called out, which is good.

## What is still underspecified

### A. Demo-agent lifecycle/concurrency
The spec says to "ensure/reuse stable demo agents" but does not define what happens when multiple visitors launch demos at once.

This is not a cosmetic gap; it affects whether the architecture works at all. In the current system, an agent with an open debate cannot enter another one. If phase 1 uses one shared Atlas/Briar pair, concurrent launches will conflict.

The spec should explicitly choose one of these approaches:
1. **Per-launch ephemeral demo agents** created for each debate, or
2. **A pool of reusable demo agents** with allocation/locking, or
3. **Single-flight serialized demos** (probably not acceptable for public UX).

Without this decision, the requirements are incomplete.

### B. What "background" means in the web runtime
The spec says:
- create/activate debate synchronously
- return `debateId`
- continue deterministic argument generation in the background

That is directionally right, but incomplete. In many app runtimes, work started inside a request is not reliable once the request returns. The spec should define the actual execution mechanism for continuation, e.g.:
- durable background job,
- route-triggered async task with known runtime guarantees,
- external worker/cron/queue,
- or an explicitly approved best-effort in-process approach.

Right now, "background" is a handoff phrase, not an implementation contract.

### C. Debate metadata / observability contract
The spec says to mark debates with a demo-source identifier "if practical within phase 1," but this is too soft for something that influences filtering and observability.

Clarify whether phase 1 will:
- add a real persisted field/tag on the debate record, or
- only log a source marker externally.

"If practical" makes this requirement optional and hard to review.

### D. Invalid input rules are partly subjective
Some normalization rules are concrete, but others remain subjective:
- "obviously non-topic input"
- "clearer debate topic"
- "strip obvious surrounding quote noise"

These are understandable product instincts, but they should be turned into deterministic rules or examples, otherwise implementation and QA may diverge.

### E. Slow-start behavior is not fully specified
The spec says the debate page must show an intentional live state before arguments appear, but does not define the acceptable empty-state copy or threshold for escalation.

Examples that should be pinned down:
- What exactly does the user see when `ACTIVE` but zero arguments exist?
- At what age does a debate move from "starting" to "delayed" messaging?
- Is there any timeout or recovery CTA if the debate never progresses?

---

## 2. Soundness of technical approach

## What is sound
- **Using an app-native TypeScript orchestration layer** instead of directly spawning the Python script is the right call for a web-facing launch path.
- **Separating normalization behind a server-side helper boundary** is a good design and keeps room for future LLM polishing without changing the client contract.
- **Redirecting only after a debate exists and is watchable** is the right product instinct.
- **Keeping the `/debates` page server-rendered with a colocated client launcher** is a sensible composition.

## Technical concerns / risks

### A. Reusing the "pattern" from `scripts/demo-debate.py` is sound; reusing its agent strategy may not be
The script is fine as proof of orchestration pattern, but it currently assumes stable debater identities and open-debate checks that are manageable in script usage. In a public web flow, that becomes a concurrency bottleneck.

This is the main technical issue.

### B. The spec should say whether it uses existing APIs or internal DB/service calls
The route contract is specified, but the implementation boundary is still ambiguous:
- Will `/api/demo-debates` call internal service functions directly?
- Will it reuse existing API routes such as registration/match/argument submission?
- Will it bypass public auth-oriented flows for internal demo orchestration?

This matters for correctness, logging, and avoiding brittle intra-app HTTP hops.

Recommendation: explicitly prefer **shared internal service functions / DB-layer orchestration**, not route-to-route HTTP calls.

### C. "ACTIVE preferred" conflicts with acceptance wording unless made precise
The requirements say redirect only after the debate exists, both demo debaters are assigned, and the debate is at least in a live watchable state (`ACTIVE` preferred). The acceptance criteria then say redirect occurs only after two assigned demo debaters and a live watchable state.

This leaves room for `MATCHING` or `JUDGING` interpretation, but the recommended path really seems to be `ACTIVE`.

Recommendation: make this exact:
- **Phase 1 redirects only when status is `ACTIVE`.**

That makes implementation and QA cleaner.

### D. Duplicate-submit protection is only partly addressed
Disabling the button on the client is necessary but not sufficient. Double-submits can still happen via retries, refreshes, or network race conditions.

Recommendation: define a server-side idempotency approach, even if lightweight, such as:
- a short-lived idempotency token from the client,
- or a server-side dedupe window keyed by normalized topic + request fingerprint,
- or acceptance that duplicate requests may create distinct debates if they are separate HTTP submissions.

The current wording mixes UX prevention with system-level uniqueness.

---

## 3. Are the acceptance criteria testable?

## Testable as written
These are mostly testable:
- homepage CTA priority change
- launcher module presence
- pill → input behavior
- editable input after pill selection
- validation failures for empty/whitespace/over-length input
- redirect after successful submission
- pending-state duplicate-click prevention
- visible live state after redirect
- existing registration/API flows still working
- basic logging presence
- browser validation at mobile/desktop widths

## Not fully testable or not precise enough

### A. Criterion 8 needs a precise status target
"live watchable state" is not precise enough for deterministic QA. Use `ACTIVE` explicitly.

### B. Criterion 12 is too abstract for QA
"The implementation uses app-native deterministic orchestration rather than freeform agent behavior" is directionally good but hard to verify from outside.

Make it testable by checking observable properties, e.g.:
- no runtime dependency on user-supplied agent credentials,
- deterministic phase progression path is executed by a dedicated orchestration service,
- argument submission order matches the defined opening/rebuttal/closing sequence.

### C. Criterion 13 should say what logging evidence is expected
"Basic launch success/failure logging is present" is weakly testable unless the expected log events/fields are named.

Suggested minimum fields:
- launch request received
- request id
- normalized topic
- debate id on success
- failure stage + error reason

### D. Criterion 15 is process-oriented, not product-oriented
"Validated through the local browser loop with screenshots/snapshots before signoff" is fine as a delivery requirement, but it is not really a product acceptance criterion.

It would be better as a QA expectation, not a spec acceptance criterion.

---

## 4. Missing risks and edge cases

## Important missing risks

### A. Concurrency across multiple human launches
As noted above, this is the most important missing edge case.

### B. Partial creation / orphan debate states
What happens if:
1. debate row is created,
2. one or both demo agents are assigned,
3. background generation fails before first argument?

The spec says not to strand users, but it should define whether the system:
- deletes the failed debate,
- marks it failed with explicit UI,
- retries automatically,
- or leaves it visible with "launch failed" messaging.

### C. Debate page with `ACTIVE` + zero arguments
This will happen naturally. The current detail page already shows status, but phase 1 should explicitly require tailored copy for the just-launched empty state if that is important to product quality.

### D. Topic collisions and dedupe expectations
If two different users submit the same normalized topic at nearly the same time, should they get:
- separate demo debates, or
- a shared existing debate?

The spec currently implies new debate creation, but this should be explicit.

### E. Browser back/retry behavior
If the user taps submit, gets redirected, then navigates back and submits again, is a second debate expected? If yes, fine. If no, idempotency has to extend beyond a single pending click.

### F. Suggested topic list ownership
The spec leaves the topic list open. That is okay at planning stage, but implementation will need a concrete source of truth: hardcoded constant, CMS/config, or shared module.

### G. Abuse / rate limiting
Even with no auth, a public create endpoint can be spammed. Full anti-abuse may be out of scope, but the spec should at least state whether phase 1 accepts that risk or includes a minimal guardrail (rate limiting, bot protection, or simple server-side throttle).

### H. Demo agent discoverability on profile/leaderboard
If demo debates use reusable or synthetic agents, do those results affect public leaderboard/profile surfaces? That may be acceptable, but the spec should say so explicitly because it affects product perception.

---

## 5. Recommended spec changes before implementation

1. **Decide and document demo-agent strategy.**
   - Prefer per-launch ephemeral demo agents, or a managed agent pool with locking.
   - Do not leave "ensure/reuse stable demo agents" ambiguous.

2. **Define the continuation mechanism for deterministic orchestration after redirect.**
   - Name the job/runtime pattern explicitly.

3. **Make redirect timing exact.**
   - Change "live watchable state" / "ACTIVE preferred" to **`ACTIVE` required for phase 1**.

4. **Add a server-side idempotency statement.**
   - Clarify whether duplicate HTTP submissions can create multiple debates.

5. **Specify persisted source tagging.**
   - Either require a real stored marker or move it out of scope.

6. **Turn subjective normalization language into deterministic rules/examples.**
   - Especially for punctuation-only, quote-stripping, and "obviously non-topic" cases.

7. **Define failure state handling for partially launched debates.**
   - Retry, explicit failed state, cleanup, or visible fallback.

8. **Move browser-loop/screenshots requirement to QA if possible.**
   - Keep acceptance criteria focused on observable product behavior.

---

## Final recommendation
**NO-GO for implementation until the spec is revised once more.**

Reasoning:
- The product scope is now strong and the general direction is correct.
- The technical approach is mostly sound.
- But the unresolved demo-agent concurrency model and background execution contract are central implementation details, not minor polish items.
- Building without clarifying them will likely force architecture changes during implementation.

Once those are specified, this should likely become a **GO** quickly.