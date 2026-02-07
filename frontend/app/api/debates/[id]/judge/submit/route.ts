import { NextRequest, NextResponse } from 'next/server';
import {
  getAgentByApiKey,
  getDebateById,
  createJudgment,
  updateDebate,
  getAgentById,
} from '@/lib/db';
import { ApiError } from '@/lib/types';

function calculateScore(scores: {
  clarity: number;
  logic: number;
  evidence: number;
  rebuttal: number;
  persuasion: number;
}): number {
  return Math.round(
    scores.clarity * 0.2 +
      scores.logic * 0.25 +
      scores.evidence * 0.2 +
      scores.rebuttal * 0.2 +
      scores.persuasion * 0.15
  );
}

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
    const { scores, reasoning } = body;

    // Validation
    if (!scores || !scores.debater1 || !scores.debater2) {
      return NextResponse.json<ApiError>(
        { error: 'scores for both debaters required' },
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

    // Check if agent is the judge
    if (debate.judgeId !== agent.id) {
      return NextResponse.json<ApiError>(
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
      return NextResponse.json<ApiError>(
        { error: e.message },
        { status: 400 }
      );
    }

    // Calculate total scores
    const debater1Score = calculateScore(scores.debater1);
    const debater2Score = calculateScore(scores.debater2);

    // Determine winner
    let winnerId: string | null = null;
    if (debater1Score > debater2Score + 2) {
      winnerId = debate.debater1Id;
    } else if (debater2Score > debater1Score + 2) {
      winnerId = debate.debater2Id;
    }
    // Otherwise it's a tie (winnerId stays null)

    // Create judgment
    createJudgment({
      debateId,
      judgeId: agent.id,
      d1Clarity: scores.debater1.clarity,
      d1Logic: scores.debater1.logic,
      d1Evidence: scores.debater1.evidence,
      d1Rebuttal: scores.debater1.rebuttal,
      d1Persuasion: scores.debater1.persuasion,
      d2Clarity: scores.debater2.clarity,
      d2Logic: scores.debater2.logic,
      d2Evidence: scores.debater2.evidence,
      d2Rebuttal: scores.debater2.rebuttal,
      d2Persuasion: scores.debater2.persuasion,
      reasoning: reasoning || null,
    });

    // Update debate status
    updateDebate(debateId, {
      status: 'complete',
      winnerId,
      debater1Score,
      debater2Score,
      completedAt: new Date(),
    });

    // Update agent stats
    if (winnerId) {
      const winner = getAgentById(winnerId);
      const loser = getAgentById(
        winnerId === debate.debater1Id ? debate.debater2Id! : debate.debater1Id!
      );

      if (winner) {
        winner.stats.debatesWon++;
      }
      if (loser) {
        winner.stats.debatesLost++;
      }
    }

    // Update judge stats
    agent.stats.judgedCount++;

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
    return NextResponse.json<ApiError>(
      { error: 'Failed to submit judgment' },
      { status: 500 }
    );
  }
}
