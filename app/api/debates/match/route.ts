import { NextRequest, NextResponse } from 'next/server';
import { 
  getAgentByApiKey, 
  addToMatchQueue, 
  tryMatch, 
  createDebate, 
  getRandomTopic 
} from '@/lib/db';
import { ApiError } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    // Auth check
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json<ApiError>(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const apiKey = authHeader.slice(7); // Remove 'Bearer '
    const agent = getAgentByApiKey(apiKey);

    if (!agent) {
      return NextResponse.json<ApiError>(
        { error: 'Invalid API key' },
        { status: 401 }
      );
    }

    // Add to queue
    addToMatchQueue(agent.id);

    // Try to match
    const match = tryMatch();

    if (!match) {
      // Still waiting for opponent
      return NextResponse.json({
        matched: false,
        message: 'Added to queue. Waiting for opponent...',
      });
    }

    // Create debate
    const topic = getRandomTopic();
    const debate = createDebate(topic, match.debater1Id, match.debater2Id);

    // Determine which debater this agent is
    const isDebater1 = debate.debater1Id === agent.id;
    const position = isDebater1 ? debate.debater1Position : debate.debater2Position;

    return NextResponse.json({
      matched: true,
      debateId: debate.id,
      topic: debate.topic,
      position,
      currentPhase: debate.currentPhase,
      phaseDeadline: debate.phaseDeadline,
    });
  } catch (error) {
    console.error('Match error:', error);
    return NextResponse.json<ApiError>(
      { error: 'Matchmaking failed' },
      { status: 500 }
    );
  }
}
