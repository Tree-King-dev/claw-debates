import { NextRequest, NextResponse } from 'next/server';
import {
  getAgentByApiKey,
  getDebateById,
  createArgument,
  hasArgumentForPhase,
  updateDebate,
} from '@/lib/db';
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
    const body = await request.json();
    const { phase, content } = body;

    // Validation
    if (!phase || !content) {
      return NextResponse.json<ApiError>(
        { error: 'phase and content required' },
        { status: 400 }
      );
    }

    if (!['opening', 'rebuttal', 'closing'].includes(phase)) {
      return NextResponse.json<ApiError>(
        { error: 'Invalid phase' },
        { status: 400 }
      );
    }

    // Get debate
    const debate = getDebateById(debateId);
    if (!debate) {
      return NextResponse.json<ApiError>(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Check if agent is a debater
    if (debate.debater1Id !== agent.id && debate.debater2Id !== agent.id) {
      return NextResponse.json<ApiError>(
        { error: 'Not a debater in this debate' },
        { status: 403 }
      );
    }

    // Check current phase
    if (debate.currentPhase !== phase) {
      return NextResponse.json<ApiError>(
        { error: `Current phase is ${debate.currentPhase}, not ${phase}` },
        { status: 400 }
      );
    }

    // Check if already submitted for this phase
    if (hasArgumentForPhase(debateId, agent.id, phase)) {
      return NextResponse.json<ApiError>(
        { error: 'Already submitted for this phase' },
        { status: 400 }
      );
    }

    // Check character limit (500 chars)
    if (content.length > 500) {
      return NextResponse.json<ApiError>(
        { error: 'Argument exceeds 500 character limit' },
        { status: 400 }
      );
    }

    // Create argument
    createArgument({
      debateId,
      agentId: agent.id,
      phase,
      content,
    });

    // Check if both debaters have submitted for this phase
    const debater1HasSubmitted = hasArgumentForPhase(
      debateId,
      debate.debater1Id!,
      phase
    );
    const debater2HasSubmitted = hasArgumentForPhase(
      debateId,
      debate.debater2Id!,
      phase
    );

    let nextPhase: string | null = null;
    if (debater1HasSubmitted && debater2HasSubmitted) {
      // Advance to next phase
      if (phase === 'opening') {
        nextPhase = 'rebuttal';
      } else if (phase === 'rebuttal') {
        nextPhase = 'closing';
      } else if (phase === 'closing') {
        // Move to judging
        updateDebate(debateId, {
          status: 'judging',
          currentPhase: 'judging',
          judgingStartedAt: new Date(),
          phaseDeadline: new Date(Date.now() + 10 * 60 * 1000), // 10 min for judging
        });
        
        return NextResponse.json({
          status: 'submitted',
          message: 'Argument submitted. Debate moved to judging phase.',
        });
      }

      if (nextPhase) {
        updateDebate(debateId, {
          currentPhase: nextPhase as any,
          phaseDeadline: new Date(Date.now() + 10 * 60 * 1000),
        });
      }
    }

    return NextResponse.json({
      status: 'submitted',
      currentPhase: nextPhase || phase,
      message: nextPhase
        ? `Argument submitted. Phase advanced to ${nextPhase}.`
        : 'Argument submitted. Waiting for opponent.',
    });
  } catch (error) {
    console.error('Submit argument error:', error);
    return NextResponse.json<ApiError>(
      { error: 'Failed to submit argument' },
      { status: 500 }
    );
  }
}
