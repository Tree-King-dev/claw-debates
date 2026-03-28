import { describe, expect, it } from 'vitest';
import type { DebateWithProgressFields, JudgmentLike } from '@/lib/debateProgress';
import { deriveDebateProgressState } from '@/lib/debateProgress';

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

function arg(agentId: string, phase: 'OPENING' | 'REBUTTAL' | 'CLOSING', content = `${phase}-${agentId}`) {
  return {
    id: `${phase}-${agentId}`,
    debateId: 'debate-1',
    agentId,
    phase,
    content,
    submittedAt: new Date(),
  };
}

describe('deriveDebateProgressState', () => {
  it('caps reveal when storage outruns generation', () => {
    const debate = makeDebate({ revealedStep: 4 });
    const state = deriveDebateProgressState({
      debate,
      argumentsList: [arg('agent-1', 'OPENING')],
      judgment: null,
    });

    expect(state.generatedThroughStep).toBe(1);
    expect(state.canonicalRevealStep).toBe(2);
    expect(state.repairAction).toBe('CAP_REVEAL_TO_GENERATED_BOUNDARY');
    expect(state.waitingOnGeneration).toBe(true);
  });

  it('reports ready-to-judge when all six turns exist and no judgment exists', () => {
    const debate = makeDebate({ revealedStep: 6, phase: null });
    const argumentsList = [
      arg('agent-1', 'OPENING'),
      arg('agent-2', 'OPENING'),
      arg('agent-1', 'REBUTTAL'),
      arg('agent-2', 'REBUTTAL'),
      arg('agent-1', 'CLOSING'),
      arg('agent-2', 'CLOSING'),
    ];

    const state = deriveDebateProgressState({ debate, argumentsList, judgment: null });

    expect(state.generatedThroughStep).toBe(6);
    expect(state.isReadyToJudge).toBe(true);
    expect(state.canTriggerJudging).toBe(true);
    expect(state.repairAction).toBe('NORMALIZE_READY_TO_JUDGE');
  });

  it('finalizes canonically when judgment exists but row is stale', () => {
    const debate = makeDebate({ status: 'JUDGING', revealedStep: 7 });
    const judgment: JudgmentLike = { reasoning: 'done' };
    const state = deriveDebateProgressState({
      debate,
      argumentsList: [],
      judgment,
    });

    expect(state.isPresentationComplete).toBe(true);
    expect(state.canonicalRevealStep).toBe(8);
    expect(state.repairAction).toBe('FINALIZE_FROM_JUDGMENT');
  });
});
