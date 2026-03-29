import { describe, expect, it } from 'vitest';
import type { DebateWithProgressFields, JudgmentLike, ArgumentLike } from '@/lib/debateProgress';
import { deriveDebateProgressState, JUDGE_CLAIM_STALE_MS } from '@/lib/debateProgress';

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

function arg(agentId: string, phase: 'OPENING' | 'REBUTTAL' | 'CLOSING', content = `${phase}-${agentId}`): ArgumentLike {
  return {
    id: `${phase}-${agentId}`,
    agentId,
    phase,
    content,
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

const judgment: JudgmentLike = { reasoning: 'The debate is over.' };

describe('deriveDebateProgressState', () => {
  describe('step-by-step reveal progression', () => {
    it('starts at step 1 with nothing visible when no args exist', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate(),
        argumentsList: [],
        judgment: null,
      });
      expect(state.generatedThroughStep).toBe(0);
      expect(state.storedRevealStep).toBe(1);
      expect(state.visibleTurnCount).toBe(0);
      expect(state.canAdvanceReveal).toBe(false);
      expect(state.waitingOnGeneration).toBe(true);
    });

    it('can advance from step 1 to 2 when first arg is generated', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 1 }),
        argumentsList: [arg('agent-1', 'OPENING')],
        judgment: null,
      });
      expect(state.generatedThroughStep).toBe(1);
      expect(state.revealableNextStep).toBe(1);
      expect(state.canAdvanceReveal).toBe(true);
    });

    it('progresses through steps 1→2→3→4→5→6', () => {
      const args = allSixArgs();
      for (let step = 1; step <= 5; step++) {
        const state = deriveDebateProgressState({
          debate: makeDebate({ revealedStep: step }),
          argumentsList: args,
          judgment: null,
        });
        if (step < 6) {
          expect(state.canAdvanceReveal).toBe(true);
          expect(state.revealableNextStep).toBe(step);
        }
      }
    });

    it('reveals the final argument at step 6 before judging starts', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(false);
      expect(state.canAdvanceReveal).toBe(true);
      expect(state.revealableNextStep).toBe(6);
    });

    it('triggers judging only after all 6 arguments are already visible', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 7, phase: null }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.visibleTurnCount).toBe(6);
      expect(state.canTriggerJudging).toBe(true);
      expect(state.canAdvanceReveal).toBe(false);
    });

    it('completes presentation when judgment exists', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'COMPLETE', revealedStep: 8, completedAt: new Date() }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.isPresentationComplete).toBe(true);
      expect(state.canonicalRevealStep).toBe(8);
      expect(state.visibleTurnCount).toBe(6);
    });
  });

  describe('reveal cannot advance past generation boundary', () => {
    it('returns null revealableNextStep when generation has not caught up', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 3 }),
        argumentsList: [arg('agent-1', 'OPENING')],
        judgment: null,
      });
      expect(state.generatedThroughStep).toBe(1);
      expect(state.revealableNextStep).toBe(null);
      expect(state.canAdvanceReveal).toBe(false);
    });

    it('caps canonical reveal step to generated boundary + 1', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 5 }),
        argumentsList: [arg('agent-1', 'OPENING'), arg('agent-2', 'OPENING')],
        judgment: null,
      });
      expect(state.generatedThroughStep).toBe(2);
      expect(state.canonicalRevealStep).toBe(3);
      expect(state.repairAction).toBe('CAP_REVEAL_TO_GENERATED_BOUNDARY');
    });
  });

  describe('canTriggerJudging conditions', () => {
    it('is true only when all 6 args exist AND revealedStep >= 7', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 7, phase: null }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(true);
    });

    it('is false when only 5 args exist', () => {
      const fiveArgs = allSixArgs().slice(0, 5);
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 7, phase: null }),
        argumentsList: fiveArgs,
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(false);
    });

    it('is false when revealedStep < 7 even with all args', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(false);
    });

    it('is false when judgment already exists', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 7, status: 'COMPLETE' }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.canTriggerJudging).toBe(false);
    });

    it('is false for FORFEITED debates', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 6, status: 'FORFEITED' }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(false);
    });
  });

  describe('waitingOnGeneration', () => {
    it('is true when reveal wants to advance but content is not ready', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 3 }),
        argumentsList: [arg('agent-1', 'OPENING'), arg('agent-2', 'OPENING')],
        judgment: null,
      });
      expect(state.waitingOnGeneration).toBe(true);
      expect(state.generatedThroughStep).toBe(2);
      expect(state.storedRevealStep).toBe(3);
    });

    it('is false when generation has caught up', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 2 }),
        argumentsList: [arg('agent-1', 'OPENING'), arg('agent-2', 'OPENING'), arg('agent-1', 'REBUTTAL')],
        judgment: null,
      });
      expect(state.waitingOnGeneration).toBe(false);
    });

    it('is false when judgment exists', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 3, status: 'COMPLETE' }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.waitingOnGeneration).toBe(false);
    });
  });

  describe('stale judge claim detection', () => {
    it('detects stale judge claim when older than 10 minutes', () => {
      const staleTime = new Date(Date.now() - JUDGE_CLAIM_STALE_MS - 1000);
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7, judgeClaimedAt: staleTime }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.isJudgeClaimStale).toBe(true);
      expect(state.repairAction).toBe('RESET_STALE_JUDGE_CLAIM');
    });

    it('does not flag fresh judge claim as stale', () => {
      const freshTime = new Date(Date.now() - 60_000);
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7, judgeClaimedAt: freshTime }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.isJudgeClaimStale).toBe(false);
    });

    it('does not flag null judgeClaimedAt as stale', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.isJudgeClaimStale).toBe(false);
    });
  });

  describe('FORFEITED debates', () => {
    it('cannot trigger judging', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'FORFEITED', revealedStep: 6 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.canTriggerJudging).toBe(false);
      expect(state.compatibilityPhaseLabel).toBe('FORFEITED');
    });
  });

  describe('repair action detection', () => {
    it('detects FINALIZE_FROM_JUDGMENT when judgment exists but status is not COMPLETE', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7 }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.repairAction).toBe('FINALIZE_FROM_JUDGMENT');
    });

    it('detects CAP_REVEAL_TO_GENERATED_BOUNDARY when reveal outruns generation', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ revealedStep: 5 }),
        argumentsList: [arg('agent-1', 'OPENING')],
        judgment: null,
      });
      expect(state.repairAction).toBe('CAP_REVEAL_TO_GENERATED_BOUNDARY');
    });

    it('detects NORMALIZE_READY_TO_JUDGE for ACTIVE with all args and step >= 7', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'ACTIVE', revealedStep: 7, phase: null }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.repairAction).toBe('NORMALIZE_READY_TO_JUDGE');
    });

    it('detects NORMALIZE_JUDGING_REVEAL when JUDGING but revealedStep < 7', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 5 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.repairAction).toBe('NORMALIZE_JUDGING_REVEAL');
    });

    it('detects RESET_STALE_JUDGE_CLAIM for stale JUDGING claim', () => {
      const staleTime = new Date(Date.now() - JUDGE_CLAIM_STALE_MS - 1000);
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7, judgeClaimedAt: staleTime }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.repairAction).toBe('RESET_STALE_JUDGE_CLAIM');
    });

    it('reports NONE when no repair is needed', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'COMPLETE', revealedStep: 8, completedAt: new Date() }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.repairAction).toBe('NONE');
      expect(state.needsRepair).toBe(false);
    });
  });

  describe('compatibility phase labels', () => {
    it('returns MATCHING for matching status', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'MATCHING' as any }),
        argumentsList: [],
        judgment: null,
      });
      expect(state.compatibilityPhaseLabel).toBe('MATCHING');
    });

    it('returns COMPLETE when judgment exists', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'COMPLETE', revealedStep: 8 }),
        argumentsList: allSixArgs(),
        judgment,
      });
      expect(state.compatibilityPhaseLabel).toBe('COMPLETE');
    });

    it('returns JUDGING when judging is in progress', () => {
      const state = deriveDebateProgressState({
        debate: makeDebate({ status: 'JUDGING', revealedStep: 7 }),
        argumentsList: allSixArgs(),
        judgment: null,
      });
      expect(state.compatibilityPhaseLabel).toBe('JUDGING');
    });
  });
});
