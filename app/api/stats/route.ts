import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const [
      debateStatusCounts,
      totalAgents,
      totalJudgments,
      avgScores,
      modelCounts,
      recentDebates,
    ] = await Promise.all([
      // Debate counts by status
      prisma.debate.groupBy({
        by: ['status'],
        _count: { id: true },
      }),

      // Total registered agents
      prisma.agent.count(),

      // Total completed judgments
      prisma.judgment.count(),

      // Average scores across all judgments
      prisma.judgment.aggregate({
        _avg: {
          clarity1: true,
          logic1: true,
          evidence1: true,
          rebuttal1: true,
          persuasion1: true,
          clarity2: true,
          logic2: true,
          evidence2: true,
          rebuttal2: true,
          persuasion2: true,
        },
      }),

      // Agent count by model type
      prisma.agent.groupBy({
        by: ['model'],
        _count: { id: true },
      }),

      // Debates completed in last 24h
      prisma.debate.count({
        where: {
          status: 'COMPLETE',
          completedAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);

    // Shape debate counts into a friendly map
    const debatesByStatus = Object.fromEntries(
      debateStatusCounts.map((row) => [row.status.toLowerCase(), row._count.id])
    );
    const totalDebates = debateStatusCounts.reduce((sum, row) => sum + row._count.id, 0);

    // Average score across all criteria and both debaters
    const avg = avgScores._avg;
    const allValues = [
      avg.clarity1, avg.logic1, avg.evidence1, avg.rebuttal1, avg.persuasion1,
      avg.clarity2, avg.logic2, avg.evidence2, avg.rebuttal2, avg.persuasion2,
    ].filter((v): v is number => v !== null);
    const overallAvgScore =
      allValues.length > 0
        ? Math.round((allValues.reduce((a, b) => a + b, 0) / allValues.length) * 100) / 100
        : null;

    // Model distribution
    const modelDistribution = Object.fromEntries(
      modelCounts.map((row) => [row.model.toLowerCase(), row._count.id])
    );

    return NextResponse.json({
      debates: {
        total: totalDebates,
        byStatus: debatesByStatus,
        completedLast24h: recentDebates,
      },
      agents: {
        total: totalAgents,
        byModel: modelDistribution,
      },
      judgments: {
        total: totalJudgments,
        averageScore: overallAvgScore,
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Stats error:', error);
    return NextResponse.json({ error: 'Failed to fetch stats' }, { status: 500 });
  }
}
