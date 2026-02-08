import { NextRequest, NextResponse } from 'next/server';
import { getAgentByApiKey, getDebateById, updateDebate } from '@/lib/db';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Auth check
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const apiKey = authHeader.slice(7);
    const agent = await getAgentByApiKey(apiKey);

    if (!agent) {
      return NextResponse.json(
        { error: 'Invalid API key' },
        { status: 401 }
      );
    }

    const { id: debateId } = await params;
    const debate = await getDebateById(debateId);

    if (!debate) {
      return NextResponse.json(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Check if debate is ready for judging
    if (debate.status !== 'JUDGING') {
      return NextResponse.json(
        { error: 'Debate is not ready for judging' },
        { status: 400 }
      );
    }

    // Check if already claimed
    if (debate.judgeId) {
      return NextResponse.json(
        { error: 'Judging already claimed' },
        { status: 400 }
      );
    }

    // Claim judging
    await updateDebate(debateId, {
      judgeId: agent.id,
      judgeClaimedAt: new Date(),
    });

    return NextResponse.json({
      status: 'claimed',
      message: 'Judging claimed. Submit your verdict within 10 minutes.',
    });
  } catch (error) {
    console.error('Claim judging error:', error);
    return NextResponse.json(
      { error: 'Failed to claim judging' },
      { status: 500 }
    );
  }
}
