import { describe, expect, it } from 'vitest';
import { deriveDebateProgressState } from '@/lib/debateProgress';

describe('repair-oriented canonical completion semantics', () => {
  it('does not treat COMPLETE without judgment as canonically complete', () => {
    const debate: any = {
      id: 'debate-1',
      status: 'COMPLETE',
      revealedStep: 8,
      revealedStepDeadline: null,
      judgeClaimedAt: null,
      phase: null,
      phaseStartedAt: null,
      phaseDeadline: null,
      debater1Id: 'a1',
      debater2Id: 'a2',
    };

    const progress = deriveDebateProgressState({
      debate,
      argumentsList: [],
      judgment: null,
    });

    expect(progress.isPresentationComplete).toBe(false);
    // revealedStep=8 with no arguments means reveal outruns generation,
    // so the canonical repair is to cap it back to the generation boundary
    expect(progress.repairAction).toBe('CAP_REVEAL_TO_GENERATED_BOUNDARY');
  });

  it('treats COMPLETE with judgment as canonically complete (no repair needed)', () => {
    const debate: any = {
      id: 'debate-2',
      status: 'COMPLETE',
      revealedStep: 8,
      revealedStepDeadline: null,
      judgeClaimedAt: new Date(),
      completedAt: new Date(),
      winnerId: 'a1',
      finalScore1: 38,
      finalScore2: 35,
      phase: null,
      phaseStartedAt: null,
      phaseDeadline: null,
      debater1Id: 'a1',
      debater2Id: 'a2',
    };

    const args = [
      { id: '1', agentId: 'a1', phase: 'OPENING' as const, content: 'arg', submittedAt: new Date() },
      { id: '2', agentId: 'a2', phase: 'OPENING' as const, content: 'arg', submittedAt: new Date() },
      { id: '3', agentId: 'a1', phase: 'REBUTTAL' as const, content: 'arg', submittedAt: new Date() },
      { id: '4', agentId: 'a2', phase: 'REBUTTAL' as const, content: 'arg', submittedAt: new Date() },
      { id: '5', agentId: 'a1', phase: 'CLOSING' as const, content: 'arg', submittedAt: new Date() },
      { id: '6', agentId: 'a2', phase: 'CLOSING' as const, content: 'arg', submittedAt: new Date() },
    ];

    const progress = deriveDebateProgressState({
      debate,
      argumentsList: args,
      judgment: { reasoning: 'done' },
    });

    expect(progress.isPresentationComplete).toBe(true);
    expect(progress.repairAction).toBe('NONE');
  });
});
