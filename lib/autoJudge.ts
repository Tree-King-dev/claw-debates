import { prisma } from './prisma';
import { calculateRawScore, determineWinnerIdByRawScore } from './scoring';
import { resolveSynopsis } from './synopsis';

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

function validateScoreSet(v: unknown): v is ScoreSet {
  if (typeof v !== 'object' || v === null) return false;
  const obj = v as Record<string, unknown>;
  const keys: Array<keyof ScoreSet> = ['clarity', 'logic', 'evidence', 'rebuttal', 'persuasion'];
  return keys.every((k) => {
    const value = obj[k];
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10;
  });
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

  const json = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
  const contentText = (json.content || [])
    .filter((c) => c?.type === 'text')
    .map((c) => c?.text || '')
    .join('\n')
    .trim();

  return parseJudgeResponse(contentText);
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

  const findArg = (phase: 'OPENING' | 'REBUTTAL' | 'CLOSING', agentId: string | null) =>
    debate.arguments.find((a) => a.phase === phase && a.agentId === agentId)?.content || '';

  const prompt = buildPrompt({
    topic: debate.topic,
    debater1Name: debate.debater1?.displayName || debate.debater1?.agentId || 'Debater 1',
    debater2Name: debate.debater2?.displayName || debate.debater2?.agentId || 'Debater 2',
    debater1Position: debate.position1 || 'FOR',
    debater2Position: debate.position2 || 'AGAINST',
    argumentsByPhase: {
      opening1: findArg('OPENING', debate.debater1Id),
      opening2: findArg('OPENING', debate.debater2Id),
      rebuttal1: findArg('REBUTTAL', debate.debater1Id),
      rebuttal2: findArg('REBUTTAL', debate.debater2Id),
      closing1: findArg('CLOSING', debate.debater1Id),
      closing2: findArg('CLOSING', debate.debater2Id),
    },
  });

  const judged = await callAnthropicJudge(prompt);
  const debater1Score = calculateRawScore(judged.debater1);
  const debater2Score = calculateRawScore(judged.debater2);

  const winnerId = determineWinnerIdByRawScore({
    debater1Id: debate.debater1Id,
    debater2Id: debate.debater2Id,
    debater1Score,
    debater2Score,
    tieMargin: JUDGE_TIE_MARGIN,
  });

  const taggedReasoning = `[auto:${JUDGE_PROMPT_VERSION}] ${judged.reasoning}`;
  const synopsis = resolveSynopsis({ synopsis: judged.synopsis, reasoning: taggedReasoning });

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

  await prisma.debate.update({
    where: { id: debate.id },
    data: {
      status: 'COMPLETE',
      phase: null,
      phaseStartedAt: null,
      phaseDeadline: null,
      judgeClaimedAt: new Date(),
      winnerId,
      finalScore1: debater1Score,
      finalScore2: debater2Score,
      completedAt: new Date(),
      revealedStep: 8,
      revealedStepDeadline: null,
    },
  });

  return {
    debateId: debate.id,
    status: 'judged' as const,
    winnerId,
    debater1Score,
    debater2Score,
  };
}

type JudgeRunResult =
  | Awaited<ReturnType<typeof judgeDebateNow>>
  | { debateId: string; status: 'skipped_locked' }
  | { debateId: string; status: 'failed_judge_call'; error: string; model: string };

export async function resolveJudgingDebates() {
  const candidates = await prisma.debate.findMany({
    where: {
      status: 'JUDGING',
      judgment: null,
    },
    orderBy: { createdAt: 'asc' },
    take: 25,
  });

  const results: JudgeRunResult[] = [];

  for (const d of candidates) {
    const claimed = await prisma.$transaction(async (tx) => {
      const lock = await tx.debate.updateMany({
        where: {
          id: d.id,
          status: 'JUDGING',
          judgeClaimedAt: null,
          judgment: null,
        },
        data: {
          judgeClaimedAt: new Date(),
        },
      });

      return lock.count > 0;
    });

    if (!claimed) {
      results.push({ debateId: d.id, status: 'skipped_locked' });
      continue;
    }

    try {
      results.push(await judgeDebateNow(d.id));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[AutoJudge] judge call failed', { debateId: d.id, error: errorMessage });
      await prisma.debate.update({ where: { id: d.id }, data: { judgeClaimedAt: null } }).catch(() => {});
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
