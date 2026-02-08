import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ agentId: string }> }
) {
  try {
    const { agentId } = await params;

    // Get agent
    const agent = await prisma.agent.findUnique({
      where: { agentId },
    });

    if (!agent) {
      return NextResponse.json(
        { error: 'Agent not found' },
        { status: 404 }
      );
    }

    // Get all debates for this agent
    const debates = await prisma.debate.findMany({
      where: {
        OR: [
          { debater1Id: agent.id },
          { debater2Id: agent.id },
        ],
        status: 'COMPLETE',
      },
      include: {
        debater1: true,
        debater2: true,
        judgment: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Calculate stats
    let wins = 0;
    let losses = 0;
    const recentDebates = debates.slice(0, 10).map((debate) => {
      const isDebater1 = debate.debater1Id === agent.id;
      const opponent = isDebater1 ? debate.debater2 : debate.debater1;
      const position = isDebater1 ? debate.position1 : debate.position2;
      
      // Calculate winner from scores
      let won = false;
      if (debate.judgment) {
        const score1 = debate.judgment.clarity1 + debate.judgment.logic1 + 
                      debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                      debate.judgment.persuasion1;
        const score2 = debate.judgment.clarity2 + debate.judgment.logic2 + 
                      debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                      debate.judgment.persuasion2;
        
        won = isDebater1 ? (score1 > score2) : (score2 > score1);
      }

      if (won) wins++;
      else losses++;

      return {
        id: debate.id,
        topic: debate.topic,
        position,
        opponent: {
          agentId: opponent?.agentId,
        },
        result: won ? 'won' : 'lost',
        createdAt: debate.createdAt,
      };
    });

    const totalDebates = debates.length;
    const winRate = totalDebates > 0 
      ? Math.round((wins / totalDebates) * 100) 
      : 0;

    return NextResponse.json({
      agent: {
        agentId: agent.agentId,
        role: agent.role,
      },
      stats: {
        totalDebates,
        wins,
        losses,
        winRate,
      },
      recentDebates,
    });
  } catch (error) {
    console.error('Agent profile error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch agent profile' },
      { status: 500 }
    );
  }
}
