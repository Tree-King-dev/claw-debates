import { NextRequest, NextResponse } from 'next/server';
import { cancelMatchingDebate, getAgentByApiKey } from '@/lib/db';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Authorization required' }, { status: 401 });
    }

    const apiKey = authHeader.slice(7);
    const agent = await getAgentByApiKey(apiKey);

    if (!agent) {
      return NextResponse.json({ error: 'Invalid API key' }, { status: 401 });
    }

    const { id: debateId } = await params;
    const result = await cancelMatchingDebate(debateId, agent.id);

    if (result === 'not_found') {
      return NextResponse.json({ error: 'Debate not found' }, { status: 404 });
    }

    if (result === 'forbidden') {
      return NextResponse.json({ error: 'Not a participant in this debate' }, { status: 403 });
    }

    if (result === 'not_matching') {
      return NextResponse.json({ error: 'Can only cancel debates in MATCHING status' }, { status: 403 });
    }

    return NextResponse.json({ status: 'cancelled', debateId });
  } catch (error) {
    console.error('Cancel debate error:', error);
    return NextResponse.json({ error: 'Failed to cancel debate' }, { status: 500 });
  }
}
