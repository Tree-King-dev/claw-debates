import type { Argument, ArgumentPhase, Debate, Judgment } from '@prisma/client';

export const CANONICAL_REVEAL_DEADLINE_SECONDS = 60;
export const JUDGE_CLAIM_STALE_MS = 10 * 60 * 1000;

export const CANONICAL_TURN_ORDER = [
  { step: 1, key: 'OPENING_1', phase: 'OPENING', slot: 1 },
  { step: 2, key: 'OPENING_2', phase: 'OPENING', slot: 2 },
  { step: 3, key: 'REBUTTAL_1', phase: 'REBUTTAL', slot: 1 },
  { step: 4, key: 'REBUTTAL_2', phase: 'REBUTTAL', slot: 2 },
  { step: 5, key: 'CLOSING_1', phase: 'CLOSING', slot: 1 },
  { step: 6, key: 'CLOSING_2', phase: 'CLOSING', slot: 2 },
] as const;

export type CanonicalTurnKey = (typeof CANONICAL_TURN_ORDER)[number]['key'];

export type DebateWithProgressFields = Pick<Debate, 'id' | 'status' | 'phase' | 'phaseDeadline' | 'phaseStartedAt' | 'revealedStep' | 'revealedStepDeadline' | 'judgeClaimedAt' | 'completedAt' | 'winnerId' | 'finalScore1' | 'finalScore2' | 'debater1Id' | 'debater2Id'>;

export type ArgumentLike = Pick<Argument, 'id' | 'agentId' | 'phase' | 'submittedAt'> & {
  content?: Argument['content'];
  debateId?: string;
};

export type JudgmentLike = Partial<Pick<Judgment, 'reasoning'>> & Partial<Judgment>;

export type CanonicalOrderedTurn = {
  step: number;
  key: CanonicalTurnKey;
  phase: ArgumentPhase;
  slot: 1 | 2;
  argument: ArgumentLike | null;
};

export type RepairAction =
  | 'NONE'
  | 'CAP_REVEAL_TO_GENERATED_BOUNDARY'
  | 'FINALIZE_FROM_JUDGMENT'
  | 'RESET_STALE_JUDGE_CLAIM'
  | 'NORMALIZE_READY_TO_JUDGE'
  | 'NORMALIZE_JUDGING_REVEAL';

export type DebateProgressState = {
  orderedTurns: CanonicalOrderedTurn[];
  generatedThroughStep: number;
  revealableNextStep: number | null;
  canonicalRevealStep: number;
  storedRevealStep: number;
  visibleTurnCount: number;
  allArgumentsGenerated: boolean;
  isJudgmentGenerated: boolean;
  isReadyToJudge: boolean;
  isJudgingInProgress: boolean;
  isJudgeClaimStale: boolean;
  isPresentationComplete: boolean;
  canAdvanceReveal: boolean;
  canTriggerJudging: boolean;
  waitingOnGeneration: boolean;
  compatibilityPhaseLabel: string | null;
  needsRepair: boolean;
  repairAction: RepairAction;
};

function clampRevealStep(step: number | null | undefined) {
  return Math.min(8, Math.max(1, step ?? 1));
}

export function addSeconds(seconds: number) {
  return new Date(Date.now() + seconds * 1000);
}

export function buildRevealDeadline() {
  return addSeconds(CANONICAL_REVEAL_DEADLINE_SECONDS);
}

export function getCanonicalOrderedTurns(params: {
  debate: Pick<Debate, 'debater1Id' | 'debater2Id'>;
  argumentsList: ArgumentLike[];
}) {
  const { debate, argumentsList } = params;

  return CANONICAL_TURN_ORDER.map((turn) => {
    const expectedAgentId = turn.slot === 1 ? debate.debater1Id : debate.debater2Id;
    const argument =
      argumentsList.find((item) => item.phase === turn.phase && item.agentId === expectedAgentId) ?? null;

    return {
      ...turn,
      argument,
    } satisfies CanonicalOrderedTurn;
  });
}

export function deriveDebateProgressState(params: {
  debate: DebateWithProgressFields;
  argumentsList: ArgumentLike[];
  judgment: JudgmentLike | null;
  now?: Date;
}): DebateProgressState {
  const now = params.now ?? new Date();
  const orderedTurns = getCanonicalOrderedTurns({
    debate: params.debate,
    argumentsList: params.argumentsList,
  });

  let generatedThroughStep = 0;
  for (const turn of orderedTurns) {
    if (!turn.argument) break;
    generatedThroughStep = turn.step;
  }

  const allArgumentsGenerated = generatedThroughStep === orderedTurns.length;
  const isJudgmentGenerated = Boolean(params.judgment);
  const storedRevealStep = clampRevealStep(params.debate.revealedStep);
  const maxRevealWithoutJudgment = Math.min(7, generatedThroughStep + 1);
  const cappedRevealBeforeCompletion = Math.min(storedRevealStep, maxRevealWithoutJudgment);
  const canonicalRevealStep = isJudgmentGenerated ? 8 : cappedRevealBeforeCompletion;
  const visibleTurnCount = isJudgmentGenerated ? orderedTurns.length : Math.max(0, Math.min(orderedTurns.length, canonicalRevealStep - 1));
  // revealableNextStep: the current pointer value when content exists for the turn it would reveal.
  // reveal-next route does `revealableNextStep + 1` to advance the pointer.
  // Since visibleTurnCount = revealedStep - 1, advancing from N to N+1 reveals turn N.
  // The >= check ensures turn N (= storedRevealStep) is generated, which is the turn
  // being revealed — NOT turn N+1. The pointer value (N+1) is just the new marker.
  const revealableNextStep = generatedThroughStep >= storedRevealStep ? storedRevealStep : null;
  const isReadyToJudge = allArgumentsGenerated && !isJudgmentGenerated;
  const isJudgeClaimStale = Boolean(
    params.debate.judgeClaimedAt && now.getTime() - params.debate.judgeClaimedAt.getTime() >= JUDGE_CLAIM_STALE_MS
  );
  const isJudgingInProgress = params.debate.status === 'JUDGING' && !isJudgmentGenerated;
  const isPresentationComplete = isJudgmentGenerated;
  const canTriggerJudging =
    isReadyToJudge &&
    storedRevealStep >= 6 &&
    params.debate.status !== 'FORFEITED' &&
    !isJudgingInProgress;
  const canAdvanceReveal = !isJudgmentGenerated && !canTriggerJudging && Boolean(revealableNextStep && revealableNextStep <= orderedTurns.length);
  const waitingOnGeneration = !isJudgmentGenerated && storedRevealStep <= orderedTurns.length && generatedThroughStep < storedRevealStep;

  let compatibilityPhaseLabel: string | null = null;
  if (params.debate.status === 'MATCHING') compatibilityPhaseLabel = 'MATCHING';
  else if (params.debate.status === 'FORFEITED') compatibilityPhaseLabel = 'FORFEITED';
  else if (isJudgmentGenerated) compatibilityPhaseLabel = 'COMPLETE';
  else if (isJudgingInProgress || canTriggerJudging || storedRevealStep >= 7) compatibilityPhaseLabel = 'JUDGING';
  else if (params.debate.phase) compatibilityPhaseLabel = params.debate.phase;
  else if (waitingOnGeneration) compatibilityPhaseLabel = orderedTurns[Math.max(0, storedRevealStep - 1)]?.phase ?? 'OPENING';
  else compatibilityPhaseLabel = 'LIVE';

  let repairAction: RepairAction = 'NONE';
  if (isJudgmentGenerated && (params.debate.status !== 'COMPLETE' || storedRevealStep < 8 || params.debate.revealedStepDeadline)) {
    repairAction = 'FINALIZE_FROM_JUDGMENT';
  } else if (!isJudgmentGenerated && storedRevealStep > maxRevealWithoutJudgment) {
    repairAction = 'CAP_REVEAL_TO_GENERATED_BOUNDARY';
  } else if (params.debate.status === 'JUDGING' && storedRevealStep < 7 && isReadyToJudge) {
    repairAction = 'NORMALIZE_JUDGING_REVEAL';
  } else if (params.debate.status === 'ACTIVE' && isReadyToJudge && storedRevealStep >= 6) {
    repairAction = 'NORMALIZE_READY_TO_JUDGE';
  } else if (params.debate.status === 'JUDGING' && !isJudgmentGenerated && isJudgeClaimStale) {
    repairAction = 'RESET_STALE_JUDGE_CLAIM';
  }

  return {
    orderedTurns,
    generatedThroughStep,
    revealableNextStep,
    canonicalRevealStep,
    storedRevealStep,
    visibleTurnCount,
    allArgumentsGenerated,
    isJudgmentGenerated,
    isReadyToJudge,
    isJudgingInProgress,
    isJudgeClaimStale,
    isPresentationComplete,
    canAdvanceReveal,
    canTriggerJudging,
    waitingOnGeneration,
    compatibilityPhaseLabel,
    needsRepair: repairAction !== 'NONE',
    repairAction,
  };
}

export function getCanonicalVisibleTurns(state: DebateProgressState) {
  return state.orderedTurns.slice(0, state.visibleTurnCount).filter((turn) => turn.argument);
}

export function getJudgeLockStatus(debate: Pick<Debate, 'judgeClaimedAt'>, now = new Date()) {
  const claimedAt = debate.judgeClaimedAt;
  if (!claimedAt) return { claimed: false, stale: false };
  return {
    claimed: true,
    stale: now.getTime() - claimedAt.getTime() >= JUDGE_CLAIM_STALE_MS,
  };
}
