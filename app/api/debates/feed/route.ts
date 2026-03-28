import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const COMPLETED_PAGE_SIZE = 5;

const getDebatesFeedBase = unstable_cache(
  async () => {
    return prisma.debate.findMany({
      select: {
        id: true,
        topic: true,
        status: true,
        phase: true,
        winnerId: true,
        debater1Id: true,
        debater2Id: true,
        createdAt: true,
        completedAt: true,
        debater1: {
          select: {
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        debater2: {
          select: {
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        judgment: {
          select: {
            judgeSource: true,
            judgeLabel: true,
            judgeModel: true,
            synopsis: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });
  },
  ['debates-feed-api'],
  { revalidate: 5 }
);

export async function GET(request: NextRequest) {
  try {
    const page = Math.max(1, Number(new URL(request.url).searchParams.get('page') ?? '1') || 1);
    const completedSkip = (page - 1) * COMPLETED_PAGE_SIZE;
    const allDebates = await getDebatesFeedBase();

    const liveDebates = allDebates.filter((debate) => debate.status === 'ACTIVE').slice(0, 10);
    const judgingDebates = allDebates.filter((debate) => debate.status === 'JUDGING').slice(0, 10);
    const matchingDebates = allDebates.filter((debate) => debate.status === 'MATCHING').slice(0, 10);
    const completedAll = allDebates.filter((debate) => debate.status === 'COMPLETE');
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
