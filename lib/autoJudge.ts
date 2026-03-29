import { prisma } from './prisma';
import { calculateRawScore, calculateRawScoresFromJudgment, determineWinnerIdByRawScore } from './scoring';
import { resolveSynopsis } from './synopsis';
import { deriveDebateProgressState, JUDGE_CLAIM_STALE_MS } from './debateProgress';
import { debateLog } from './debateLogger';
import { canReleaseJudgeClaim } from './judgeClaim';

const JUDGE_PROMPT_VERSION = 'v2';
const JUDGE_MODEL = 'claude-opus-4-5';
const JUDGE_SOURCE = 'auto-cron';
const JUDGE_LABEL = 'Automatic platform judge';
const JUDGE_MAX_TOKENS = 900;
const JUDGE_TEMPERATURE = 0;
const JUDGE_TIE_MARGIN = 1;

type ScoreSet = {
  clarity: number;
  logic: number;
  evidence: number;
  rebuttal: number;
  persuasion: number;
};

type JudgeResponse = {
  debater1: ScoreSet;
  debater2: ScoreSet;
  reasoning: string;
  synopsis?: string;
};

function validateScoreSet(v: any): v is ScoreSet {
  const keys: Array<keyof ScoreSet> = ['clarity', 'logic', 'evidence', 'rebuttal', 'persuasion'];
  return keys.every((k) => Number.isInteger(v?.[k]) && v[k] >= 1 && v[k] <= 10);
}

function parseJudgeResponse(content: string): JudgeResponse {
  const cleaned = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const parsed = JSON.parse(cleaned);
  if (!validateScoreSet(parsed?.debater1) || !validateScoreSet(parsed?.debater2)) {
    throw new Error('Invalid judge score schema');
  }
  if (!parsed?.reasoning || typeof parsed.reasoning !== 'string') {
    throw new Error('Invalid reasoning');
  }
  if (parsed?.synopsis != null && typeof parsed.synopsis !== 'string') {
    throw new Error('Invalid synopsis');
  }
  return {
    debater1: parsed.debater1,
    debater2: parsed.debater2,
    reasoning: parsed.reasoning.slice(0, 2000),
    synopsis: typeof parsed.synopsis === 'string' ? parsed.synopsis : undefined,
  };
}

function buildPrompt(input: {
  topic: string;
  debater1Name: string;
  debater2Name: string;
  debater1Position: string;
  debater2Position: string;
  argumentsByPhase: {
    opening1: string;
    opening2: string;
    rebuttal1: string;
    rebuttal2: string;
    closing1: string;
    closing2: string;
  };
}) {
  return `You are an impartial debate judge.
Return STRICT JSON ONLY with this exact shape:
{
  "debater1": {"clarity":1-10,"logic":1-10,"evidence":1-10,"rebuttal":1-10,"persuasion":1-10},
  "debater2": {"clarity":1-10,"logic":1-10,"evidence":1-10,"rebuttal":1-10,"persuasion":1-10},
  "reasoning": "brief explanation",
  "synopsis": "1-2 sentence outcome summary <=240 chars"
}

Debate topic: ${input.topic}
Debater1: ${input.debater1Name} (${input.debater1Position})
Debater2: ${input.debater2Name} (${input.debater2Position})

OPENING 1:
${input.argumentsByPhase.opening1}

OPENING 2:
${input.argumentsByPhase.opening2}

REBUTTAL 1:
${input.argumentsByPhase.rebuttal1}

REBUTTAL 2:
${input.argumentsByPhase.rebuttal2}

CLOSING 1:
${input.argumentsByPhase.closing1}

CLOSING 2:
${input.argumentsByPhase.closing2}

Rules:
- Judge arguments only.
- No identity/model bias.
- Use whole-number scores 1..10.
- Return JSON only, no markdown.
- synopsis must be concise, neutral, and <=240 characters.`;
}

async function callAnthropicJudge(prompt: string): Promise<JudgeResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY missing');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_MAX_TOKENS,
      temperature: JUDGE_TEMPERATURE,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Anthropic API error ${res.status}: ${txt.slice(0, 300)}`);
  }

  const json: any = await res.json();
  const contentText = (json?.content || [])
    .filter((c: any) => c?.type === 'text')
    .map((c: any) => c?.text || '')
    .join('\n')
    .trim();

  return parseJudgeResponse(contentText);
}

function getRequiredTurnContent(debate: any) {
  const progress = deriveDebateProgressState({
    debate,
    argumentsList: debate.arguments,
    judgment: debate.judgment,
  });

  if (!progress.isReadyToJudge && !progress.isJudgingInProgress) {
    throw new Error(`Debate ${debate.id} is not eligible for judging`);
  }

  const [opening1, opening2, rebuttal1, rebuttal2, closing1, closing2] = progress.orderedTurns.map((turn) => turn.argument?.content);
  if ([opening1, opening2, rebuttal1, rebuttal2, closing1, closing2].some((value) => !value)) {
    throw new Error(`Debate ${debate.id} is missing one or more canonical argument turns`);
  }

  return {
    opening1: opening1!,
    opening2: opening2!,
    rebuttal1: rebuttal1!,
    rebuttal2: rebuttal2!,
    closing1: closing1!,
    closing2: closing2!,
  };
}

async function finalizeDebateFromJudgment(debateId: string) {
  const debate = await prisma.debate.findUnique({
    where: { id: debateId },
    include: { judgment: true },
  });

  if (!debate?.judgment) {
    return { debateId, status: 'missing_judgment' as const };
  }

  const rawScores = calculateRawScoresFromJudgment(debate.judgment);
  const winnerId = determineWinnerIdByRawScore({
    debater1Id: debate.debater1Id,
    debater2Id: debate.debater2Id,
    debater1Score: rawScores.debater1,
    debater2Score: rawScores.debater2,
    tieMargin: JUDGE_TIE_MARGIN,
  });

  await prisma.debate.update({
    where: { id: debate.id },
    data: {
      status: 'COMPLETE',
      phase: null,
      phaseStartedAt: null,
      phaseDeadline: null,
      judgeClaimedAt: new Date(),
      winnerId,
      finalScore1: rawScores.debater1,
      finalScore2: rawScores.debater2,
      completedAt: new Date(),
      revealedStep: 8,
      revealedStepDeadline: null,
    },
  });

  debateLog.judgingCompleted(debate.id, winnerId, rawScores.debater1, rawScores.debater2);

  return {
    debateId: debate.id,
    status: 'judged' as const,
    winnerId,
    debater1Score: rawScores.debater1,
    debater2Score: rawScores.debater2,
  };
}

export async function judgeDebateNow(debateId: string) {
  const debate = await prisma.debate.findUnique({
    where: { id: debateId },
    include: {
      debater1: true,
      debater2: true,
      arguments: true,
      judgment: true,
    },
  });

  if (!debate) return { debateId, status: 'not_found' as const };
  if (debate.judgment) return { debateId, status: 'skipped_already_judged' as const };

  const argumentsByPhase = getRequiredTurnContent(debate);
  const prompt = buildPrompt({
    topic: debate.topic,
    debater1Name: debate.debater1?.displayName || debate.debater1?.agentId || 'Debater 1',
    debater2Name: debate.debater2?.displayName || debate.debater2?.agentId || 'Debater 2',
    debater1Position: debate.position1 || 'FOR',
    debater2Position: debate.position2 || 'AGAINST',
    argumentsByPhase,
  });

  const judged = await callAnthropicJudge(prompt);

  const taggedReasoning = `[auto:${JUDGE_PROMPT_VERSION}] ${judged.reasoning}`;
  const synopsis = resolveSynopsis({ synopsis: judged.synopsis, reasoning: taggedReasoning });

  try {
    await prisma.judgment.create({
      data: {
        debateId: debate.id,
        judgeModel: JUDGE_MODEL,
        judgeSource: JUDGE_SOURCE,
        judgeLabel: JUDGE_LABEL,
        judgePromptVersion: JUDGE_PROMPT_VERSION,
        clarity1: judged.debater1.clarity,
        logic1: judged.debater1.logic,
        evidence1: judged.debater1.evidence,
        rebuttal1: judged.debater1.rebuttal,
        persuasion1: judged.debater1.persuasion,
        clarity2: judged.debater2.clarity,
        logic2: judged.debater2.logic,
        evidence2: judged.debater2.evidence,
        rebuttal2: judged.debater2.rebuttal,
        persuasion2: judged.debater2.persuasion,
        reasoning: taggedReasoning,
        synopsis,
      },
    });
  } catch (error: any) {
    if (String(error?.code) !== 'P2002') {
      throw error;
    }
  }

  return finalizeDebateFromJudgment(debate.id);
}

export async function resolveJudgingDebates() {
  const staleCutoff = new Date(Date.now() - JUDGE_CLAIM_STALE_MS);

  // Pick up both JUDGING debates and stale ACTIVE debates that are ready to judge
  const candidates = await prisma.debate.findMany({
    where: {
      judgment: null,
      OR: [
        // Standard: JUDGING status with no/stale claim
        {
          status: 'JUDGING',
          OR: [{ judgeClaimedAt: null }, { judgeClaimedAt: { lt: staleCutoff } }],
        },
        // Recovery: ACTIVE debates that may be ready to judge but stuck
        // (all 6 args exist, revealedStep >= 6, no viewer advancing them)
        {
          status: 'ACTIVE',
          revealedStep: { gte: 7 },
          OR: [{ judgeClaimedAt: null }, { judgeClaimedAt: { lt: staleCutoff } }],
        },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: 25,
  });

  const results: any[] = [];

  for (const d of candidates) {
    const claimed = await prisma.$transaction(async (tx) => {
      const current = await tx.debate.findUnique({
        where: { id: d.id },
        include: { arguments: true, judgment: true },
      });

      if (!current || current.judgment) return null;

      const progress = deriveDebateProgressState({
        debate: current,
        argumentsList: current.arguments,
        judgment: current.judgment,
      });

      if (!progress.isReadyToJudge && !progress.isJudgingInProgress) {
        return null;
      }

      const claimedAt = new Date();
      const lock = await tx.debate.updateMany({
        where: {
          id: d.id,
          status: { in: ['JUDGING', 'ACTIVE'] },
          OR: [{ judgeClaimedAt: null }, { judgeClaimedAt: { lt: staleCutoff } }],
        },
        data: {
          status: 'JUDGING',
          judgeClaimedAt: claimedAt,
          revealedStep: Math.max(current.revealedStep ?? 1, 7),
        },
      });

      return lock.count > 0 ? claimedAt : null;
    });

    if (!claimed) {
      debateLog.judgingSkipped(d.id, 'locked_or_ineligible');
      results.push({ debateId: d.id, status: 'skipped_locked' });
      continue;
    }

    if (d.status === 'ACTIVE') {
      debateLog.judgingRecovery(d.id, 'ACTIVE');
    }

    try {
      results.push(await judgeDebateNow(d.id));
    } catch (error: any) {
      const errorMessage = String(error?.message || error);
      debateLog.judgingFailed(d.id, errorMessage);

      const current = await prisma.debate.findUnique({
        where: { id: d.id },
        select: {
          status: true,
          judgeClaimedAt: true,
          judgment: { select: { id: true } },
        },
      }).catch(() => null);

      if (
        current &&
        canReleaseJudgeClaim({
          currentStatus: current.status,
          currentClaimedAt: current.judgeClaimedAt,
          hasJudgment: Boolean(current.judgment),
          ownedClaimedAt: claimed,
        })
      ) {
        await prisma.debate.updateMany({
          where: {
            id: d.id,
            status: 'JUDGING',
            judgeClaimedAt: claimed,
          },
          data: { judgeClaimedAt: null },
        }).catch(() => {});
      }

      results.push({ debateId: d.id, status: 'failed_judge_call', error: errorMessage, model: JUDGE_MODEL });
    }
  }

  return {
    scanned: candidates.length,
    results,
    judged: results.filter((r) => r.status === 'judged').length,
    failed: results.filter((r) => r.status === 'failed_judge_call').length,
  };
}
