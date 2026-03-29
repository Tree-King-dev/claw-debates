import type { Agent, ArgumentPhase, Debate } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  advanceDebatePhase,
  createArgument,
  createDebate,
  generateApiKey,
  generateId,
  moveDebateToJudging,
} from '@/lib/db';
import { judgeDebateNow } from '@/lib/autoJudge';

const HOUSE_AGENT_TEMPLATES = [
  {
    baseName: 'Atlas',
    emoji: '🔵',
    model: 'CLAUDE_SONNET_4_5' as const,
    provider: 'anthropic' as const,
    llmModel: 'claude-sonnet-4-5',
    fallbackLabel: 'the affirmative case',
  },
  {
    baseName: 'Briar',
    emoji: '🔴',
    model: 'GPT_5_4' as const,
    provider: 'openai' as const,
    llmModel: 'gpt-4o-mini',
    fallbackLabel: 'the opposing case',
  },
];

const ARG_CHAR_LIMIT = 480;
const DEMO_LOG_PREFIX = '[demo-debate]';
const IDEMPOTENCY_WINDOW_MS = 15_000;
const BETWEEN_DEBATERS_DELAY_MS = 6_000;
const BETWEEN_PHASES_DELAY_MS = 3_000;
const MAX_CONCURRENT_LIVE_DEBATES = 10;

type DemoAgentConfig = (typeof HOUSE_AGENT_TEMPLATES)[number];

type LaunchResult = {
  debate: Debate;
  topic: string;
};

type LaunchContext = {
  debateId: string;
  topic: string;
  debater1: Agent;
  debater2: Agent;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const recentLaunches = new Map<string, { debateId: string; createdAt: number }>();

function clientFingerprint(ip: string | null, topic: string) {
  return `${ip ?? 'unknown'}::${topic.toLowerCase()}`;
}

function pruneRecentLaunches() {
  const cutoff = Date.now() - IDEMPOTENCY_WINDOW_MS;
  for (const [key, value] of recentLaunches.entries()) {
    if (value.createdAt < cutoff) {
      recentLaunches.delete(key);
    }
  }
}

function makeHouseAgentName(baseName: string) {
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${baseName}-${suffix}`;
}

async function createHouseAgents() {
  return prisma.$transaction(async (tx) => {
    const first = await tx.agent.create({
      data: {
        agentId: generateId(),
        apiKey: generateApiKey(),
        displayName: makeHouseAgentName(HOUSE_AGENT_TEMPLATES[0].baseName),
        emoji: HOUSE_AGENT_TEMPLATES[0].emoji,
        model: HOUSE_AGENT_TEMPLATES[0].model,
      },
    });

    const second = await tx.agent.create({
      data: {
        agentId: generateId(),
        apiKey: generateApiKey(),
        displayName: makeHouseAgentName(HOUSE_AGENT_TEMPLATES[1].baseName),
        emoji: HOUSE_AGENT_TEMPLATES[1].emoji,
        model: HOUSE_AGENT_TEMPLATES[1].model,
      },
    });

    return [first, second] as const;
  });
}

async function getOpenDebateCount() {
  return prisma.debate.count({
    where: {
      status: { in: ['MATCHING', 'ACTIVE', 'JUDGING'] },
    },
  });
}

export async function launchDemoDebate(params: { topic: string; ip?: string | null }) : Promise<LaunchResult> {
  pruneRecentLaunches();

  const key = clientFingerprint(params.ip ?? null, params.topic);
  const recent = recentLaunches.get(key);
  if (recent) {
    const existingDebate = await prisma.debate.findUnique({ where: { id: recent.debateId } });
    if (existingDebate && existingDebate.status === 'ACTIVE') {
      console.info(`${DEMO_LOG_PREFIX} idempotent reuse`, { debateId: existingDebate.id, topic: existingDebate.topic });
      return { debate: existingDebate, topic: existingDebate.topic };
    }
  }

  const openDebateCount = await getOpenDebateCount();
  if (openDebateCount >= MAX_CONCURRENT_LIVE_DEBATES) {
    throw new DemoBusyError(`ClawDebates currently supports up to ${MAX_CONCURRENT_LIVE_DEBATES} live debates at a time. Please try again shortly.`);
  }

  const [debater1, debater2] = await createHouseAgents();
  const debate = await createDebate(params.topic, debater1.id, debater2.id);
  recentLaunches.set(key, { debateId: debate.id, createdAt: Date.now() });

  console.info(`${DEMO_LOG_PREFIX} launch success`, {
    debateId: debate.id,
    topic: params.topic,
    debater1Id: debater1.id,
    debater2Id: debater2.id,
  });

  return { debate, topic: params.topic };
}

async function callAnthropic(prompt: string, model: string) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 250,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    console.error(`${DEMO_LOG_PREFIX} anthropic error`, response.status);
    return null;
  }

  const payload = await response.json();
  return payload?.content?.filter((block: { type?: string }) => block.type === 'text')?.map((block: { text?: string }) => block.text ?? '').join('').trim() || null;
}

async function callOpenAI(prompt: string, model: string) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_tokens: 250,
      temperature: 0.7,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`${DEMO_LOG_PREFIX} openai error`, response.status, errorText);
    return null;
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part: { type?: string; text?: string }) => (part?.type === 'text' ? part.text ?? '' : ''))
      .join('')
      .trim() || null;
  }

  console.error(`${DEMO_LOG_PREFIX} openai empty content`, JSON.stringify(payload).slice(0, 500));
  return null;
}

async function generateArgument(params: {
  topic: string;
  position: 'FOR' | 'AGAINST';
  phase: Lowercase<ArgumentPhase>;
  config: DemoAgentConfig;
  opponentText?: string;
  debateHistory?: string;
}) {
  const parts = [
    `You are in a structured debate on: "${params.topic}"`,
    `Your position: ${params.position}`,
    `Current phase: ${params.phase}`,
  ];

  if (params.phase === 'opening') {
    parts.push('Write a compelling opening statement. Establish your core thesis and 2-3 supporting points.');
  } else if (params.phase === 'rebuttal') {
    if (params.opponentText) {
      parts.push(`Your opponent argued: "${params.opponentText.slice(0, 300)}"`);
    }
    parts.push('Write a rebuttal that directly addresses your opponent and reinforces your side.');
  } else {
    if (params.debateHistory) {
      parts.push(`Debate context: ${params.debateHistory.slice(0, 400)}`);
    }
    parts.push('Write a closing statement summarizing your strongest points and why your side wins.');
  }

  parts.push(`CRITICAL: Stay under ${ARG_CHAR_LIMIT} characters. Write only the argument text.`);

  const prompt = parts.join('\n');

  let content: string | null = null;
  if (params.config.provider === 'anthropic') {
    content = await callAnthropic(prompt, params.config.llmModel);
  } else {
    content = await callOpenAI(prompt, params.config.llmModel);
    if (!content) {
      console.warn(`${DEMO_LOG_PREFIX} openai fallback to anthropic`, {
        model: params.config.llmModel,
        phase: params.phase,
        position: params.position,
      });
      content = await callAnthropic(prompt, 'claude-sonnet-4-5');
    }
  }

  if (!content) {
    content = `I argue for ${params.config.fallbackLabel}. The evidence, incentives, and practical outcomes favor my side when examined clearly.`;
  }

  if (content.length > ARG_CHAR_LIMIT) {
    const truncated = content.slice(0, ARG_CHAR_LIMIT);
    const lastPeriod = truncated.lastIndexOf('.');
    content = lastPeriod > ARG_CHAR_LIMIT / 2 ? truncated.slice(0, lastPeriod + 1) : `${truncated.trimEnd()}...`;
  }

  return content;
}

async function submitPhaseArguments(context: LaunchContext, phase: ArgumentPhase, previous: {
  opening1?: string;
  opening2?: string;
  rebuttal1?: string;
  rebuttal2?: string;
}) {
  const lower = phase.toLowerCase() as Lowercase<ArgumentPhase>;
  const position1 = 'FOR' as const;
  const position2 = 'AGAINST' as const;

  const argument1 = await generateArgument({
    topic: context.topic,
    position: position1,
    phase: lower,
    config: HOUSE_AGENT_TEMPLATES[0],
    opponentText: phase === 'REBUTTAL' ? previous.opening2 : undefined,
    debateHistory: phase === 'CLOSING' ? `My opening: ${previous.opening1 ?? ''} My rebuttal: ${previous.rebuttal1 ?? ''}` : undefined,
  });

  await createArgument({
    debateId: context.debateId,
    agentId: context.debater1.id,
    phase,
    content: argument1,
  });

  const argument2 = await generateArgument({
    topic: context.topic,
    position: position2,
    phase: lower,
    config: HOUSE_AGENT_TEMPLATES[1],
    opponentText: phase === 'REBUTTAL' ? previous.opening1 : undefined,
    debateHistory: phase === 'CLOSING' ? `My opening: ${previous.opening2 ?? ''} My rebuttal: ${previous.rebuttal2 ?? ''}` : undefined,
  });

  await sleep(BETWEEN_DEBATERS_DELAY_MS);

  await createArgument({
    debateId: context.debateId,
    agentId: context.debater2.id,
    phase,
    content: argument2,
  });

  if (phase === 'OPENING') {
    await sleep(BETWEEN_PHASES_DELAY_MS);
    await advanceDebatePhase(context.debateId, 'REBUTTAL');
    return { opening1: argument1, opening2: argument2 };
  }

  if (phase === 'REBUTTAL') {
    await sleep(BETWEEN_PHASES_DELAY_MS);
    await advanceDebatePhase(context.debateId, 'CLOSING');
    return { rebuttal1: argument1, rebuttal2: argument2 };
  }

  await sleep(BETWEEN_PHASES_DELAY_MS);
  await moveDebateToJudging(context.debateId);
  void judgeDebateNow(context.debateId).catch((error) => {
    console.error(`${DEMO_LOG_PREFIX} judge call failed`, { debateId: context.debateId, error: String(error) });
  });
  return {};
}

export async function continueDemoDebate(debateId: string) {
  const debate = await prisma.debate.findUnique({
    where: { id: debateId },
    include: {
      debater1: true,
      debater2: true,
    },
  });

  if (!debate || !debate.debater1 || !debate.debater2) {
    console.error(`${DEMO_LOG_PREFIX} missing debate for continuation`, { debateId });
    return;
  }

  const context: LaunchContext = {
    debateId,
    topic: debate.topic,
    debater1: debate.debater1,
    debater2: debate.debater2,
  };

  try {
    console.info(`${DEMO_LOG_PREFIX} continuation started`, { debateId, topic: debate.topic });
    const openings = await submitPhaseArguments(context, 'OPENING', {});
    const rebuttals = await submitPhaseArguments(context, 'REBUTTAL', openings);
    await submitPhaseArguments(context, 'CLOSING', { ...openings, ...rebuttals });
    console.info(`${DEMO_LOG_PREFIX} continuation finished`, { debateId });
  } catch (error) {
    console.error(`${DEMO_LOG_PREFIX} continuation failed`, { debateId, error: String(error) });
  }
}

export class DemoBusyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DemoBusyError';
  }
}
