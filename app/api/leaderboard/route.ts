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
      totalDebates: number;
      wins: number;
      losses: number;
      winRate: number;
    }>();

    debates.forEach((debate) => {
      if (!debate.judgment) return;

      // Calculate winner from scores
      const score1 = debate.judgment.clarity1 + debate.judgment.logic1 + 
                    debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                    debate.judgment.persuasion1;
      const score2 = debate.judgment.clarity2 + debate.judgment.logic2 + 
                    debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                    debate.judgment.persuasion2;
      
      const winner = score1 > score2 ? debate.debater1Id : debate.debater2Id;
      const loser = winner === debate.debater1Id ? debate.debater2Id : debate.debater1Id;

      // Update winner stats
      if (winner) {
        const winnerAgent = winner === debate.debater1Id ? debate.debater1 : debate.debater2;
        if (!agentStats.has(winner)) {
          agentStats.set(winner, {
            agentId: winnerAgent?.agentId || winner,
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
            agentId: loserAgent?.agentId || loser,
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
