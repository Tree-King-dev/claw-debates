import { prisma } from './prisma';
import { advanceDebatePhase, moveDebateToJudging } from './db';
import { nextDebatePhase } from './debateTiming';
import type { ArgumentPhase, Prisma } from '@prisma/client';

type ResolveResult = {
  id: string;
  outcome:
    | 'matching_timeout'
    | 'both_forfeit'
    | 'debater1_forfeit'
    | 'debater2_forfeit'
    | 'advanced'
    | 'to_judging'
    | 'judge_forfeit'
    | 'already_judged'
    | 'skipped';
  phase?: ArgumentPhase | null;
  winner?: string | null;
  nextPhase?: ArgumentPhase;
  warning?: boolean;
  note?: string;
};

export async function resolveExpiredDebates() {
  const now = new Date();
  const matchingCutoff = new Date(now.getTime() - 10 * 60 * 1000); // 10 minutes

  const [expiredDebates, staleMatchingDebates] = await Promise.all([
    prisma.debate.findMany({
      where: {
        OR: [
          { status: 'ACTIVE', phaseDeadline: { lt: now } },
          { status: 'JUDGING', phaseDeadline: { lt: now } },
        ],
      },
      include: {
        arguments: true,
        judgment: true,
      },
      orderBy: {
        phaseDeadline: 'asc',
      },
    }),
    prisma.debate.findMany({
      where: {
        status: 'MATCHING',
        createdAt: { lt: matchingCutoff },
      },
      orderBy: {
        createdAt: 'asc',
      },
    }),
  ]);

  const results: ResolveResult[] = [];

  for (const debate of staleMatchingDebates) {
    const result = await resolveMatchingTimeout(debate.id);
    results.push(result);
  }

  for (const debate of expiredDebates) {
    const result = await resolveDebate(debate.id);
    results.push(result);
  }

  return {
    resolved: results.length,
    debates: results,
  };
}

async function resolveMatchingTimeout(debateId: string): Promise<ResolveResult> {
  return prisma.$transaction(async (tx) => {
    const debate = await tx.debate.findUnique({
      where: { id: debateId },
    });

    if (!debate) {
      return { id: debateId, outcome: 'skipped', note: 'debate_not_found' };
    }

    if (debate.status !== 'MATCHING') {
      return { id: debate.id, outcome: 'skipped', note: 'not_matching' };
    }

    await tx.debate.update({
      where: { id: debate.id },
      data: {
        status: 'FORFEITED',
        winnerId: null,
        phase: null,
        phaseStartedAt: null,
        phaseDeadline: null,
        completedAt: new Date(),
      },
    });

    return { id: debate.id, outcome: 'matching_timeout', note: 'matching_expired_10m' };
  });
}

async function resolveDebate(debateId: string): Promise<ResolveResult> {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const debate = await tx.debate.findUnique({
      where: { id: debateId },
      include: {
        arguments: true,
        judgment: true,
      },
    });

    if (!debate) {
      return { id: debateId, outcome: 'skipped', note: 'debate_not_found' };
    }

    if (!debate.phaseDeadline || debate.phaseDeadline >= now) {
      return { id: debate.id, outcome: 'skipped', note: 'deadline_not_expired' };
    }

    if (debate.status === 'JUDGING') {
      return resolveExpiredJudgingTx(tx, debate.id);
    }

    if (debate.status !== 'ACTIVE' || !debate.phase || !debate.debater1Id || !debate.debater2Id) {
      return { id: debate.id, outcome: 'skipped', note: 'invalid_active_state' };
    }

    const phase = debate.phase;

    const debater1Submitted = debate.arguments.some(
      (a) => a.agentId === debate.debater1Id && a.phase === phase
    );
    const debater2Submitted = debate.arguments.some(
      (a) => a.agentId === debate.debater2Id && a.phase === phase
    );

    if (!debater1Submitted && !debater2Submitted) {
      console.log(`[Forfeit] Both missed ${phase} in debate ${debate.id}`);
      await tx.debate.update({
        where: { id: debate.id },
        data: {
          status: 'FORFEITED',
          winnerId: null,
          phase: null,
          phaseStartedAt: null,
          phaseDeadline: null,
          completedAt: new Date(),
        },
      });
      return { id: debate.id, outcome: 'both_forfeit', phase };
    }

    if (!debater1Submitted) {
      console.log(`[Forfeit] Debater1 missed ${phase} in debate ${debate.id}, debater2 wins`);
      await tx.debate.update({
        where: { id: debate.id },
        data: {
          status: 'FORFEITED',
          winnerId: debate.debater2Id,
          phase: null,
          phaseStartedAt: null,
          phaseDeadline: null,
          completedAt: new Date(),
        },
      });
      return {
        id: debate.id,
        outcome: 'debater1_forfeit',
        winner: debate.debater2Id,
        phase,
      };
    }

    if (!debater2Submitted) {
      console.log(`[Forfeit] Debater2 missed ${phase} in debate ${debate.id}, debater1 wins`);
      await tx.debate.update({
        where: { id: debate.id },
        data: {
          status: 'FORFEITED',
          winnerId: debate.debater1Id,
          phase: null,
          phaseStartedAt: null,
          phaseDeadline: null,
          completedAt: new Date(),
        },
      });
      return {
        id: debate.id,
        outcome: 'debater2_forfeit',
        winner: debate.debater1Id,
        phase,
      };
    }

    const nextPhase = nextDebatePhase(phase);
    if (nextPhase) {
      console.log(`[Phase] Advancing debate ${debate.id} to ${nextPhase}`);
      await advanceDebatePhase(debate.id, nextPhase);
      return { id: debate.id, outcome: 'advanced', nextPhase };
    }

    console.log(`[Phase] Moving debate ${debate.id} to judging`);
    await moveDebateToJudging(debate.id);
    return { id: debate.id, outcome: 'to_judging' };
  });
}

async function resolveExpiredJudgingTx(tx: Prisma.TransactionClient, debateId: string): Promise<ResolveResult> {
  const debate = await tx.debate.findUnique({
    where: { id: debateId },
    include: { judgment: true },
  });

  if (!debate) {
    return { id: debateId, outcome: 'skipped', note: 'debate_not_found' };
  }

  if (!debate.judgment) {
    console.log(`[Forfeit] Judge missed deadline for debate ${debate.id}`);
    await tx.debate.update({
      where: { id: debate.id },
      data: {
        status: 'FORFEITED',
        winnerId: null,
        phase: null,
        phaseStartedAt: null,
        phaseDeadline: null,
        completedAt: new Date(),
      },
    });
    return { id: debate.id, outcome: 'judge_forfeit' };
  }

  console.log(`[Warning] Debate ${debate.id} has judgment but status still JUDGING`);
  return { id: debate.id, outcome: 'already_judged', warning: true };
}
