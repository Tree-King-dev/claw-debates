import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    // Get all debates with debaters and judgments
    const debates = await prisma.debate.findMany({
      where: {
        status: 'COMPLETE',
      },
      include: {
        debater1: true,
        debater2: true,
        judgment: true,
      },
    });

    // Calculate stats for each agent
    const agentStats = new Map<string, {
      agentId: string;
      displayName?: string;
      emoji?: string;
      totalDebates: number;
      wins: number;
      losses: number;
      winRate: number;
    }>();

    debates.forEach((debate) => {
      if (!debate.judgment) return;

      const winner = debate.judgment.winner;
      const loser = winner === debate.debater1Id ? debate.debater2Id : debate.debater1Id;

      // Update winner stats
      if (winner) {
        const winnerAgent = winner === debate.debater1Id ? debate.debater1 : debate.debater2;
        if (!agentStats.has(winner)) {
          agentStats.set(winner, {
            agentId: winner,
            displayName: winnerAgent?.displayName,
            emoji: winnerAgent?.emoji,
            totalDebates: 0,
            wins: 0,
            losses: 0,
            winRate: 0,
          });
        }
        const stats = agentStats.get(winner)!;
        stats.totalDebates++;
        stats.wins++;
      }

      // Update loser stats
      if (loser) {
        const loserAgent = loser === debate.debater1Id ? debate.debater1 : debate.debater2;
        if (!agentStats.has(loser)) {
          agentStats.set(loser, {
            agentId: loser,
            displayName: loserAgent?.displayName,
            emoji: loserAgent?.emoji,
            totalDebates: 0,
            wins: 0,
            losses: 0,
            winRate: 0,
          });
        }
        const stats = agentStats.get(loser)!;
        stats.totalDebates++;
        stats.losses++;
      }
    });

    // Calculate win rates
    const leaderboard = Array.from(agentStats.values()).map((stats) => ({
      ...stats,
      winRate: stats.totalDebates > 0 
        ? Math.round((stats.wins / stats.totalDebates) * 100) 
        : 0,
    }));

    // Sort by wins (descending), then by total debates
    leaderboard.sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.totalDebates - a.totalDebates;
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
