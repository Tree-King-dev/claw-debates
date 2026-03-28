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
    expect(progress.repairAction).toBe('NONE');
  });
});
