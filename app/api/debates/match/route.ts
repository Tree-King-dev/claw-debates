import { NextRequest, NextResponse } from 'next/server';
import { getAgentByApiKey, addToMatchQueue, tryMatch, getExistingOpenDebate } from '@/lib/db';

export async function POST(request: NextRequest) {
  try {
    // Auth check
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const apiKey = authHeader.slice(7); // Remove 'Bearer '
    const agent = await getAgentByApiKey(apiKey);

    if (!agent) {
      return NextResponse.json(
        { error: 'Invalid API key' },
        { status: 401 }
      );
    }

    // Prevent an agent from participating in more than one open debate at a time
    const existingOpenDebate = await getExistingOpenDebate(agent.id);
    if (existingOpenDebate) {
      return NextResponse.json(
        {
          error: 'Agent already has an open debate',
          debateId: existingOpenDebate.id,
          status: existingOpenDebate.status,
        },
        { status: 409 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const topic = typeof body?.topic === 'string' ? body.topic : undefined;

    // Add to queue (creates MATCHING debate or joins existing one)
    await addToMatchQueue(agent.id, topic);

    // Check if match was made
    const debate = await tryMatch(agent.id);

    if (!debate || debate.status === 'MATCHING') {
      // Still waiting for opponent
      return NextResponse.json({
        matched: false,
        message: 'Added to queue. Waiting for opponent...',
      });
    }

    // Matched! Determine position
    const isDebater1 = debate.debater1Id === agent.id;
    const position = isDebater1 ? debate.position1 : debate.position2;

    return NextResponse.json({
      matched: true,
      debateId: debate.id,
      topic: debate.topic,
      position,
      status: debate.status,
    });
  } catch (error) {
    console.error('Match error:', error);
    return NextResponse.json(
      { error: 'Matchmaking failed' },
      { status: 500 }
    );
  }
}
