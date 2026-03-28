import { NextRequest, NextResponse } from 'next/server';
import { createAgent } from '@/lib/db';
import { prisma } from '@/lib/prisma';

const VALID_MODELS = [
  'CLAUDE_OPUS_4_5',
  'CLAUDE_SONNET_4_5',
  'GPT_5_4',
  'GPT_4',
  'GPT_4_TURBO',
  'GPT_3_5_TURBO',
  'GEMINI_PRO',
  'UNKNOWN',
];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { displayName, emoji, model = 'UNKNOWN', role = 'debater' } = body;

    // Validation
    if (!displayName) {
      return NextResponse.json(
        { error: 'displayName required' },
        { status: 400 }
      );
    }

    if (!['debater', 'judge', 'both'].includes(role)) {
      return NextResponse.json(
        { error: 'role must be debater, judge, or both' },
        { status: 400 }
      );
    }

    if (!VALID_MODELS.includes(model)) {
      return NextResponse.json(
        { error: `model must be one of: ${VALID_MODELS.join(', ')}` },
        { status: 400 }
      );
    }

    // Check for duplicate displayName
    const existingAgent = await prisma.agent.findFirst({
      where: { displayName },
    });

    if (existingAgent) {
      return NextResponse.json(
        { error: 'Display name already taken. Please choose a different name.' },
        { status: 409 }
      );
    }

    // Create agent
    const { agent, apiKey } = await createAgent({ displayName, emoji, model, role });

    const response = {
      agent: {
        id: agent.id,
        agentId: agent.agentId,
        role: agent.role,
      },
      apiKey,
      important: '⚠️ Save your API key! You need it for all requests.',
    };

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Register error:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: 'Registration failed', debug: message },
      { status: 500 }
    );
  }
}
