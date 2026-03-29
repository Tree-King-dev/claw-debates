import { prisma } from './prisma';
import { deriveDebateProgressState } from './debateProgress';
import { debateLog } from './debateLogger';

type RepairResult = {
  debateId: string;
  action: string;
};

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

  if (progress.repairAction === 'FINALIZE_FROM_JUDGMENT') {
    await prisma.debate.update({
      where: { id: debateId },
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
    return { debateId, action: progress.repairAction };
  }

  if (progress.repairAction === 'CAP_REVEAL_TO_GENERATED_BOUNDARY') {
    await prisma.debate.update({
      where: { id: debateId },
      data: {
        revealedStep: progress.canonicalRevealStep,
      },
    });
    return { debateId, action: progress.repairAction };
  }

  if (progress.repairAction === 'NORMALIZE_READY_TO_JUDGE') {
    await prisma.debate.update({
      where: { id: debateId },
      data: {
        status: 'ACTIVE',
        phase: null,
        phaseStartedAt: null,
        phaseDeadline: null,
        judgeClaimedAt: null,
        revealedStepDeadline: null,
      },
    });
    return { debateId, action: progress.repairAction };
  }

  if (progress.repairAction === 'NORMALIZE_JUDGING_REVEAL') {
    await prisma.debate.update({
      where: { id: debateId },
      data: {
        status: 'JUDGING',
        revealedStep: 7,
      },
    });
    return { debateId, action: progress.repairAction };
  }

  if (progress.repairAction === 'RESET_STALE_JUDGE_CLAIM') {
    await prisma.debate.update({
      where: { id: debateId },
      data: {
        judgeClaimedAt: null,
        revealedStepDeadline: null,
      },
    });
    return { debateId, action: progress.repairAction };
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
