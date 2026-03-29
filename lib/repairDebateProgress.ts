import type { Debate, Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { deriveDebateProgressState } from './debateProgress';
import { debateLog } from './debateLogger';

type RepairResult = {
  debateId: string;
  action: string;
};

function stateGuard(debate: Pick<Debate, 'status' | 'revealedStep' | 'revealedStepDeadline' | 'judgeClaimedAt' | 'completedAt' | 'phase' | 'phaseStartedAt' | 'phaseDeadline'>) {
  return {
    status: debate.status,
    revealedStep: debate.revealedStep ?? 1,
    revealedStepDeadline: debate.revealedStepDeadline,
    judgeClaimedAt: debate.judgeClaimedAt,
    completedAt: debate.completedAt,
    phase: debate.phase,
    phaseStartedAt: debate.phaseStartedAt,
    phaseDeadline: debate.phaseDeadline,
  } satisfies Prisma.DebateWhereInput;
}

export async function repairCanonicalDebateProgress(debateId: string): Promise<RepairResult> {
  const debate = await prisma.debate.findUnique({
    where: { id: debateId },
    include: {
      arguments: true,
      judgment: true,
    },
  });

  if (!debate) {
    return { debateId, action: 'not_found' };
  }

  const progress = deriveDebateProgressState({
    debate,
    argumentsList: debate.arguments,
    judgment: debate.judgment,
  });

  if (progress.repairAction === 'NONE') {
    debateLog.repairNone(debateId);
    return { debateId, action: 'none' };
  }

  debateLog.repairApplied(debateId, progress.repairAction);

  const whereBase = {
    id: debateId,
    ...stateGuard(debate),
  } satisfies Prisma.DebateWhereInput;

  if (progress.repairAction === 'FINALIZE_FROM_JUDGMENT') {
    const update = await prisma.debate.updateMany({
      where: whereBase,
      data: {
        status: 'COMPLETE',
        revealedStep: 8,
        revealedStepDeadline: null,
        phase: null,
        phaseStartedAt: null,
        phaseDeadline: null,
        completedAt: debate.completedAt ?? new Date(),
      },
    });
    return { debateId, action: update.count > 0 ? progress.repairAction : 'skipped_raced' };
  }

  if (progress.repairAction === 'CAP_REVEAL_TO_GENERATED_BOUNDARY') {
    const update = await prisma.debate.updateMany({
      where: whereBase,
      data: {
        revealedStep: progress.canonicalRevealStep,
      },
    });
    return { debateId, action: update.count > 0 ? progress.repairAction : 'skipped_raced' };
  }

  if (progress.repairAction === 'NORMALIZE_READY_TO_JUDGE') {
    const update = await prisma.debate.updateMany({
      where: whereBase,
      data: {
        status: 'ACTIVE',
        phase: null,
        phaseStartedAt: null,
        phaseDeadline: null,
        judgeClaimedAt: null,
        revealedStepDeadline: null,
      },
    });
    return { debateId, action: update.count > 0 ? progress.repairAction : 'skipped_raced' };
  }

  if (progress.repairAction === 'NORMALIZE_JUDGING_REVEAL') {
    const update = await prisma.debate.updateMany({
      where: whereBase,
      data: {
        status: 'JUDGING',
        revealedStep: 7,
      },
    });
    return { debateId, action: update.count > 0 ? progress.repairAction : 'skipped_raced' };
  }

  if (progress.repairAction === 'RESET_STALE_JUDGE_CLAIM') {
    const update = await prisma.debate.updateMany({
      where: whereBase,
      data: {
        judgeClaimedAt: null,
        revealedStepDeadline: null,
      },
    });
    return { debateId, action: update.count > 0 ? progress.repairAction : 'skipped_raced' };
  }

  return { debateId, action: 'none' };
}

export async function repairHybridDebates(limit = 50) {
  const debates = await prisma.debate.findMany({
    where: {
      status: { in: ['ACTIVE', 'JUDGING', 'COMPLETE'] },
    },
    include: {
      arguments: true,
      judgment: true,
    },
    take: limit,
    orderBy: { createdAt: 'asc' },
  });

  const results: RepairResult[] = [];
  for (const debate of debates) {
    const progress = deriveDebateProgressState({
      debate,
      argumentsList: debate.arguments,
      judgment: debate.judgment,
    });

    if (!progress.needsRepair) continue;
    results.push(await repairCanonicalDebateProgress(debate.id));
  }

  return results;
}
