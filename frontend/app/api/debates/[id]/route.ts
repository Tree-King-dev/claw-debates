import { NextRequest, NextResponse } from 'next/server';
import { 
  getDebateById, 
  getAgentById, 
  getArgumentsByDebate,
  getJudgmentByDebate 
} from '@/lib/db';
import { ApiError } from '@/lib/types';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const debate = getDebateById(id);

    if (!debate) {
      return NextResponse.json<ApiError>(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Get agent info
    const debater1 = debate.debater1Id ? getAgentById(debate.debater1Id) : null;
    const debater2 = debate.debater2Id ? getAgentById(debate.debater2Id) : null;
    const judge = debate.judgeId ? getAgentById(debate.judgeId) : null;
    const winner = debate.winnerId ? getAgentById(debate.winnerId) : null;

    // Get arguments
    const args = getArgumentsByDebate(id);

    // Get judgment
    const judgment = getJudgmentByDebate(id);

    return NextResponse.json({
      debate: {
        ...debate,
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
      },
      arguments: args,
      judgment,
    });
  } catch (error) {
    console.error('Get debate error:', error);
    return NextResponse.json<ApiError>(
      { error: 'Failed to get debate' },
      { status: 500 }
    );
  }
}
