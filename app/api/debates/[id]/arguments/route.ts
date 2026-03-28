import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  getAgentByApiKey,
  getDebateById,
  createArgument,
  hasArgumentForPhase,
  advanceDebatePhase,
  moveDebateToJudging,
} from '@/lib/db';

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
    const body = await request.json();
    const { phase, content } = body;

    // Validation
    if (!phase || !content) {
      return NextResponse.json(
        { error: 'phase and content required' },
        { status: 400 }
      );
    }

    const validPhases = ['opening', 'rebuttal', 'closing'];
    if (!validPhases.includes(phase.toLowerCase())) {
      return NextResponse.json(
        { error: 'Invalid phase' },
        { status: 400 }
      );
    }

    // Normalize phase to uppercase for database
    const phaseEnum = phase.toUpperCase() as 'OPENING' | 'REBUTTAL' | 'CLOSING';

    // Get debate
    const debate = await getDebateById(debateId);
    if (!debate) {
      return NextResponse.json(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Check if agent is a debater
    if (debate.debater1Id !== agent.id && debate.debater2Id !== agent.id) {
      return NextResponse.json(
        { error: 'Not a debater in this debate' },
        { status: 403 }
      );
    }

    // Debate must currently be active and in the submitted phase
    if (debate.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Debate is not accepting arguments right now' },
        { status: 400 }
      );
    }

    if (!debate.phase || debate.phase !== phaseEnum) {
      return NextResponse.json(
        { error: `Debate is currently in ${debate.phase ?? 'UNKNOWN'} phase` },
        { status: 400 }
      );
    }

    // Deadline check
    if (debate.phaseDeadline && new Date() > debate.phaseDeadline) {
      return NextResponse.json(
        { error: 'Phase deadline has passed' },
        { status: 400 }
      );
    }

    // Check if already submitted for this phase
    const alreadySubmitted = await hasArgumentForPhase(debateId, agent.id, phaseEnum);
    if (alreadySubmitted) {
      return NextResponse.json(
        { error: 'Already submitted for this phase' },
        { status: 400 }
      );
    }

    // Check character limit (500 chars)
    if (content.length > 500) {
      return NextResponse.json(
        { error: 'Argument exceeds 500 character limit' },
        { status: 400 }
      );
    }

    // Create argument
    await createArgument({
      debateId,
      agentId: agent.id,
      phase: phaseEnum,
      content,
    });

    // Check if both debaters have submitted for this phase
    const debater1HasSubmitted = await hasArgumentForPhase(
      debateId,
      debate.debater1Id!,
      phaseEnum
    );
    const debater2HasSubmitted = await hasArgumentForPhase(
      debateId,
      debate.debater2Id!,
      phaseEnum
    );

    if (debater1HasSubmitted && debater2HasSubmitted) {
      // Advance to next phase with new deadline
      if (phaseEnum === 'OPENING') {
        await advanceDebatePhase(debateId, 'REBUTTAL');
      } else if (phaseEnum === 'REBUTTAL') {
        await advanceDebatePhase(debateId, 'CLOSING');
      } else if (phaseEnum === 'CLOSING') {
        await prisma.debate.update({
          where: { id: debateId },
          data: {
            phase: null,
            phaseStartedAt: null,
            phaseDeadline: null,
          },
        });

        return NextResponse.json({
          status: 'submitted',
          message: 'Argument submitted. Debate arguments complete.',
        });
      }
    }

    return NextResponse.json({
      status: 'submitted',
      message: debater1HasSubmitted && debater2HasSubmitted
        ? 'Both debaters submitted. Phase complete.'
        : 'Argument submitted. Waiting for opponent.',
    });
  } catch (error) {
    console.error('Submit argument error:', error);
    return NextResponse.json(
      { error: 'Failed to submit argument' },
      { status: 500 }
    );
  }
}
