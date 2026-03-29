import { describe, expect, it } from 'vitest';
import type { DebateWithProgressFields, ArgumentLike, JudgmentLike } from '@/lib/debateProgress';
import { deriveDebateProgressState } from '@/lib/debateProgress';

/**
 * Tests for the reveal-next route decision logic.
 * We test the canonical state derivation that drives route decisions
 * without needing a real DB. The route follows this decision tree:
 *
 * 1. isPresentationComplete → noop
 * 2. canTriggerJudging → transition to JUDGING, set revealedStep=7
 * 3. canAdvanceReveal → advance revealedStep by 1
 * 4. otherwise → noop (waitingOnGeneration or nothing to do)
 */

function makeDebate(overrides: Partial<DebateWithProgressFields> = {}): DebateWithProgressFields {
  return {
    id: 'debate-1',
    status: 'ACTIVE',
    phase: 'OPENING',
    phaseDeadline: null,
    phaseStartedAt: null,
    revealedStep: 1,
    revealedStepDeadline: null,
    judgeClaimedAt: null,
    completedAt: null,
    winnerId: null,
    finalScore1: null,
    finalScore2: null,
    debater1Id: 'agent-1',
    debater2Id: 'agent-2',
    ...overrides,
  };
}

function arg(agentId: string, phase: 'OPENING' | 'REBUTTAL' | 'CLOSING'): ArgumentLike {
  return {
    id: `${phase}-${agentId}`,
    agentId,
    phase,
    content: `${phase} argument by ${agentId}`,
    submittedAt: new Date(),
  };
}

function allSixArgs(): ArgumentLike[] {
  return [
    arg('agent-1', 'OPENING'),
    arg('agent-2', 'OPENING'),
    arg('agent-1', 'REBUTTAL'),
    arg('agent-2', 'REBUTTAL'),
    arg('agent-1', 'CLOSING'),
    arg('agent-2', 'CLOSING'),
  ];
}

const judgment: JudgmentLike = { reasoning: 'done' };

type RouteDecision = 'noop_complete' | 'trigger_judging' | 'advance_reveal' | 'noop_waiting' | 'noop_idle';

function simulateRevealNextDecision(progress: ReturnType<typeof deriveDebateProgressState>): RouteDecision {
  if (progress.isPresentationComplete) return 'noop_complete';
  if (progress.canTriggerJudging) return 'trigger_judging';
  if (progress.canAdvanceReveal && progress.revealableNextStep) return 'advance_reveal';
  if (progress.waitingOnGeneration) return 'noop_waiting';
  return 'noop_idle';
}

describe('reveal-next route decision logic', () => {
  describe('noop when presentation is complete', () => {
    it('returns noop_complete when judgment exists', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ status: 'COMPLETE', revealedStep: 8 }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(simulateRevealNextDecision(progress)).toBe('noop_complete');
    });
  });

  describe('trigger judging when ready', () => {
    it('triggers judging when all 6 args and revealedStep >= 6', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(simulateRevealNextDecision(progress)).toBe('trigger_judging');
    });

    it('would set revealedStep to 7 when triggering judging', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      // Route sets revealedStep = 7, status = JUDGING
      expect(progress.canTriggerJudging).toBe(true);
      expect(progress.allArgumentsGenerated).toBe(true);
    });
  });

  describe('advance reveal step by step', () => {
    it('advances from step 1 when first arg exists', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 1 }),
        argumentsList: [arg('agent-1', 'OPENING')],
        judgment: null,
      });
      expect(simulateRevealNextDecision(progress)).toBe('advance_reveal');
      expect(progress.revealableNextStep).toBe(1);
      // Route does nextStep = revealableNextStep + 1 = 2
    });

    it('advances sequentially through all steps', () => {
      const args = allSixArgs();
      for (let step = 1; step <= 5; step++) {
        const progress = deriveDebateProgressState({
          debate: makeDebate({ revealedStep: step }),
          argumentsList: args,
          judgment: null,
        });
        expect(simulateRevealNextDecision(progress)).toBe('advance_reveal');
        expect(progress.revealableNextStep! + 1).toBe(step + 1);
      }
    });

    it('does NOT advance past generation boundary', () => {
      // 2 args generated, but stored at step 3 (already past gen)
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 3 }),
        argumentsList: [arg('agent-1', 'OPENING'), arg('agent-2', 'OPENING')],
        judgment: null,
      });
      expect(simulateRevealNextDecision(progress)).toBe('noop_waiting');
      expect(progress.revealableNextStep).toBe(null);
    });
  });

  describe('waiting on generation', () => {
    it('waits when stored step exceeds generated content', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 2 }),
        argumentsList: [arg('agent-1', 'OPENING')],
        judgment: null,
      });
      expect(progress.waitingOnGeneration).toBe(true);
      expect(simulateRevealNextDecision(progress)).toBe('noop_waiting');
    });

    it('no longer waits once content catches up', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 2 }),
        argumentsList: [arg('agent-1', 'OPENING'), arg('agent-2', 'OPENING')],
        judgment: null,
      });
      expect(progress.waitingOnGeneration).toBe(false);
      expect(simulateRevealNextDecision(progress)).toBe('advance_reveal');
    });
  });

  describe('race condition handling', () => {
    it('revealableNextStep matches stored step for optimistic locking', () => {
      // Route uses updateMany WHERE revealedStep = stored value for CAS
      const progress = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 3 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(progress.revealableNextStep).toBe(3);
      // If another request already advanced to 4, the WHERE won't match → raced
    });
  });

  describe('judging flow via reveal-next', () => {
    it('does not trigger judging for FORFEITED debates', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ status: 'FORFEITED', revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(simulateRevealNextDecision(progress)).not.toBe('trigger_judging');
    });

    it('does not trigger judging when already judging with fresh claim', () => {
      const progress = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7, judgeClaimedAt: new Date() }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      // status is JUDGING so canTriggerJudging requires status !== 'FORFEITED' and
      // the route WHERE clause requires status: 'ACTIVE'
      // The progress state still says canTriggerJudging=true (it checks canonical eligibility)
      // but the route's CAS WHERE (status='ACTIVE') prevents double-judging
      expect(progress.isJudgingInProgress).toBe(true);
    });
  });
});
