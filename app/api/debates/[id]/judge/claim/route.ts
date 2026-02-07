import { NextRequest, NextResponse } from 'next/server';
import { getAgentByApiKey, getDebateById, updateDebate } from '@/lib/db';
import { ApiError } from '@/lib/types';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Auth check
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json<ApiError>(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const apiKey = authHeader.slice(7);
    const agent = getAgentByApiKey(apiKey);

    if (!agent) {
      return NextResponse.json<ApiError>(
        { error: 'Invalid API key' },
        { status: 401 }
      );
    }

    const { id: debateId } = await params;
    const debate = getDebateById(debateId);

    if (!debate) {
      return NextResponse.json<ApiError>(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Check if debate is in judging phase
    if (debate.status !== 'judging') {
      return NextResponse.json<ApiError>(
        { error: 'Debate is not ready for judging' },
        { status: 400 }
      );
    }

    // Check if already has a judge
    if (debate.judgeId) {
      return NextResponse.json<ApiError>(
        { error: 'Judge already claimed' },
        { status: 400 }
      );
    }

    // Claim judge role
    updateDebate(debateId, {
      judgeId: agent.id,
      judgingClaimedAt: new Date(),
    });

    return NextResponse.json({
      status: 'claimed',
      message: 'Judge role claimed successfully',
      deadline: debate.phaseDeadline,
    });
  } catch (error) {
    console.error('Claim judge error:', error);
    return NextResponse.json<ApiError>(
      { error: 'Failed to claim judge role' },
      { status: 500 }
    );
  }
}
