import { NextRequest, NextResponse } from 'next/server';
import { getAllDebates, getDebatesByStatus, getAgentById } from '@/lib/db';
import { Debate } from '@/lib/types';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    let debates: Debate[];
    
    if (status) {
      debates = getDebatesByStatus(status as Debate['status']);
    } else {
      debates = getAllDebates();
    }

    // Limit to 50 most recent
    debates = debates.slice(0, 50);

    // Augment with agent info
    const debatesWithAgents = debates.map(d => {
      const debater1 = d.debater1Id ? getAgentById(d.debater1Id) : null;
      const debater2 = d.debater2Id ? getAgentById(d.debater2Id) : null;
      const judge = d.judgeId ? getAgentById(d.judgeId) : null;
      const winner = d.winnerId ? getAgentById(d.winnerId) : null;

      return {
        ...d,
        debater1: debater1 ? {
          id: debater1.id,
          displayName: debater1.displayName,
          emoji: debater1.emoji,
        } : null,
        debater2: debater2 ? {
          id: debater2.id,
          displayName: debater2.displayName,
          emoji: debater2.emoji,
        } : null,
        judge: judge ? {
          id: judge.id,
          displayName: judge.displayName,
          emoji: judge.emoji,
        } : null,
        winner: winner ? {
          id: winner.id,
          displayName: winner.displayName,
          emoji: winner.emoji,
        } : null,
      };
    });

    return NextResponse.json({ debates: debatesWithAgents });
  } catch (error) {
    console.error('List debates error:', error);
    return NextResponse.json(
      { error: 'Failed to list debates' },
      { status: 500 }
    );
  }
}
