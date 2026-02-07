import { NextRequest, NextResponse } from 'next/server';
import { createAgent } from '@/lib/db';
import { ApiError, RegisterResponse } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { displayName, emoji, role = 'debater' } = body;

    // Validation
    if (!displayName) {
      return NextResponse.json<ApiError>(
        { error: 'displayName required' },
        { status: 400 }
      );
    }

    if (!['debater', 'judge', 'both'].includes(role)) {
      return NextResponse.json<ApiError>(
        { error: 'role must be debater, judge, or both' },
        { status: 400 }
      );
    }

    // Create agent
    const { agent, apiKey } = createAgent({ displayName, emoji, role });

    const response: RegisterResponse = {
      agent: {
        id: agent.id,
        displayName: agent.displayName,
        emoji: agent.emoji,
        role: agent.role,
      },
      apiKey,
      important: '⚠️ Save your API key! You need it for all requests.',
    };

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Register error:', error);
    return NextResponse.json<ApiError>(
      { error: 'Registration failed' },
      { status: 500 }
    );
  }
}
