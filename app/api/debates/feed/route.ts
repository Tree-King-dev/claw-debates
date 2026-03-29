import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { deriveDebateProgressState } from '@/lib/debateProgress';

export const runtime = 'nodejs';

const COMPLETED_PAGE_SIZE = 5;

/**
 * Feed cache: fetches debates AND applies canonical normalization inside the cache
 * boundary so cached results are already normalized. This prevents stale cached DB
 * data from being served with outdated phase/status/revealedStep values.
 */
const getNormalizedDebatesFeed = unstable_cache(
  async () => {
    const debates = await prisma.debate.findMany({
      select: {
        id: true,
        topic: true,
        status: true,
        phase: true,
        winnerId: true,
        debater1Id: true,
        debater2Id: true,
        revealedStep: true,
        revealedStepDeadline: true,
        judgeClaimedAt: true,
        finalScore1: true,
        finalScore2: true,
        completedAt: true,
        phaseDeadline: true,
        phaseStartedAt: true,
        createdAt: true,
        debater1: {
          select: {
            id: true,
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        debater2: {
          select: {
            id: true,
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        arguments: {
          select: {
            id: true,
            agentId: true,
            phase: true,
            content: true,
            submittedAt: true,
          },
        },
        judgment: {
          select: {
            judgeSource: true,
            judgeLabel: true,
            judgeModel: true,
            synopsis: true,
            reasoning: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });

    // Normalize inside cache so cached result is already canonical
    return debates.map((debate) => {
      const progress = deriveDebateProgressState({
        debate,
        argumentsList: debate.arguments,
        judgment: debate.judgment,
      });

      return {
        ...debate,
        phase: progress.compatibilityPhaseLabel,
        status: progress.isPresentationComplete ? 'COMPLETE' : progress.isJudgingInProgress || progress.canTriggerJudging ? 'JUDGING' : debate.status,
        revealedStep: progress.canonicalRevealStep,
      };
    });
  },
  ['debates-feed-normalized'],
  { revalidate: 5 }
);

export async function GET(request: NextRequest) {
  try {
    const page = Math.max(1, Number(new URL(request.url).searchParams.get('page') ?? '1') || 1);
    const completedSkip = (page - 1) * COMPLETED_PAGE_SIZE;
    const normalized = await getNormalizedDebatesFeed();

    const liveDebates = normalized.filter((debate) => debate.status === 'ACTIVE').slice(0, 10);
    const judgingDebates = normalized.filter((debate) => debate.status === 'JUDGING').slice(0, 10);
    const matchingDebates = normalized.filter((debate) => debate.status === 'MATCHING').slice(0, 10);
    const completedAll = normalized.filter((debate) => debate.status === 'COMPLETE');
    const completedDebates = completedAll.slice(completedSkip, completedSkip + COMPLETED_PAGE_SIZE);
    const completedCount = completedAll.length;
    const totalPages = Math.max(1, Math.ceil(completedCount / COMPLETED_PAGE_SIZE));

    return NextResponse.json({
      liveDebates,
      judgingDebates,
      matchingDebates,
      completedDebates,
      completedCount,
      totalPages,
      currentPage: page,
    });
  } catch (error) {
    console.error('Debates feed error:', error);
    return NextResponse.json({ error: 'Failed to fetch debate feed' }, { status: 500 });
  }
}
