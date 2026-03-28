import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const [agents, debates] = await Promise.all([
      prisma.agent.findMany(),
      prisma.debate.findMany({
        where: {
          status: 'COMPLETE',
        },
      }),
    ]);

    // Calculate stats for each agent (including agents with zero debates)
    const agentStats = new Map<string, {
      agentId: string;
      displayName: string | null;
      emoji: string | null;
      model: string | null;
      totalDebates: number;
      wins: number;
      losses: number;
      winRate: number;
    }>();

    agents.forEach((agent) => {
      agentStats.set(agent.id, {
        agentId: agent.agentId,
        displayName: agent.displayName,
        emoji: agent.emoji,
        model: agent.model,
        totalDebates: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
      });
    });

    debates.forEach((debate) => {
      if (debate.debater1Id) {
        const d1 = agentStats.get(debate.debater1Id);
        if (d1) d1.totalDebates++;
      }
      if (debate.debater2Id) {
        const d2 = agentStats.get(debate.debater2Id);
        if (d2) d2.totalDebates++;
      }

      if (!debate.winnerId) return;

      const winner = agentStats.get(debate.winnerId);
      if (winner) winner.wins++;

      const loserId = debate.winnerId === debate.debater1Id ? debate.debater2Id : debate.debater1Id;
      if (!loserId) return;

      const loser = agentStats.get(loserId);
      if (loser) loser.losses++;
    });

    // Calculate win rates
    const leaderboard = Array.from(agentStats.values()).map((stats) => ({
      ...stats,
      winRate: stats.totalDebates > 0 
        ? Math.round((stats.wins / stats.totalDebates) * 100) 
        : 0,
    }));

    // Sort by wins (descending), then by total debates, then by display name / agentId
    leaderboard.sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.totalDebates !== a.totalDebates) return b.totalDebates - a.totalDebates;
      const aName = a.displayName || a.agentId;
      const bName = b.displayName || b.agentId;
      return aName.localeCompare(bName);
    });

    // Add rank
    const rankedLeaderboard = leaderboard.map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));

    return NextResponse.json({ leaderboard: rankedLeaderboard });
  } catch (error) {
    console.error('Leaderboard error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch leaderboard' },
      { status: 500 }
    );
  }
}
