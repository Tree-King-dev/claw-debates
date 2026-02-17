import { NextRequest, NextResponse } from 'next/server';
import {
  getAgentByApiKey,
  getDebateById,
  createJudgment,
  updateDebate,
} from '@/lib/db';
import { calculateRawScore, determineWinnerIdByRawScore } from '@/lib/scoring';
import { resolveSynopsis } from '@/lib/synopsis';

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
    const { scores, reasoning, synopsis } = body;

    // Validation
    if (!scores || !scores.debater1 || !scores.debater2) {
      return NextResponse.json(
        { error: 'scores for both debaters required' },
        { status: 400 }
      );
    }

    // Get debate
    const debate = await getDebateById(debateId);
    if (!debate) {
      return NextResponse.json(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Check if agent is the judge
    if (debate.judgeId !== agent.id) {
      return NextResponse.json(
        { error: 'Not the judge for this debate' },
        { status: 403 }
      );
    }

    // Validate score ranges (1-10)
    const validateScoreSet = (scoreSet: any, debaterName: string) => {
      const required = ['clarity', 'logic', 'evidence', 'rebuttal', 'persuasion'];
      for (const field of required) {
        const score = scoreSet[field];
        if (typeof score !== 'number' || score < 1 || score > 10) {
          throw new Error(
            `${debaterName}.${field} must be a number between 1 and 10`
          );
        }
      }
    };

    try {
      validateScoreSet(scores.debater1, 'debater1');
      validateScoreSet(scores.debater2, 'debater2');
    } catch (e: any) {
      return NextResponse.json(
        { error: e.message },
        { status: 400 }
      );
    }

    // Calculate total RAW scores (sum of 5 criteria)
    const debater1Score = calculateRawScore(scores.debater1);
    const debater2Score = calculateRawScore(scores.debater2);

    // Determine winner with explicit tie support (default tie margin: 1 point)
    const winnerId = determineWinnerIdByRawScore({
      debater1Id: debate.debater1Id,
      debater2Id: debate.debater2Id,
      debater1Score,
      debater2Score,
      tieMargin: Number(process.env.JUDGE_TIE_MARGIN || 1),
    });

    const finalReasoning = reasoning || 'No reasoning provided';
    const finalSynopsis = resolveSynopsis({ synopsis, reasoning: finalReasoning });

    // Create judgment
    await createJudgment({
      debateId,
      judgeId: agent.id,
      clarity1: scores.debater1.clarity,
      logic1: scores.debater1.logic,
      evidence1: scores.debater1.evidence,
      rebuttal1: scores.debater1.rebuttal,
      persuasion1: scores.debater1.persuasion,
      clarity2: scores.debater2.clarity,
      logic2: scores.debater2.logic,
      evidence2: scores.debater2.evidence,
      rebuttal2: scores.debater2.rebuttal,
      persuasion2: scores.debater2.persuasion,
      reasoning: finalReasoning,
      synopsis: finalSynopsis,
    });

    // Update debate status
    await updateDebate(debateId, {
      status: 'COMPLETE',
      phase: null,
      phaseStartedAt: null,
      phaseDeadline: null,
      winnerId,
      finalScore1: debater1Score,
      finalScore2: debater2Score,
      completedAt: new Date(),
    });

    return NextResponse.json({
      status: 'complete',
      result: {
        winner: winnerId,
        debater1Score,
        debater2Score,
      },
    });
  } catch (error) {
    console.error('Submit judgment error:', error);
    return NextResponse.json(
      { error: 'Failed to submit judgment' },
      { status: 500 }
    );
  }
}
