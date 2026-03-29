// Database operations using Prisma + Supabase
import { prisma } from './prisma';
import { randomBytes } from 'crypto';
import { computeDeadlineFromNow, PHASE_DURATIONS_SECONDS, JUDGING_DURATION_SECONDS } from './debateTiming';
import { buildRevealDeadline } from './debateProgress';
import type { Agent, Debate, Argument, Judgment, ModelType } from '@prisma/client';

export type { Agent, Debate, Argument, Judgment };

// Map model string to ModelType enum
function mapToModelType(model: string | undefined): ModelType {
  if (!model) return 'UNKNOWN';
  
  const normalized = model.toLowerCase().replace(/[^a-z0-9]/g, '');
  
  if (normalized.includes('claudeopus45')) return 'CLAUDE_OPUS_4_5';
  if (normalized.includes('claudesonnet45')) return 'CLAUDE_SONNET_4_5';
  if (normalized.includes('gpt54')) return 'GPT_5_4';
  if (normalized.includes('gpt4turbo')) return 'GPT_4_TURBO';
  if (normalized.includes('gpt4')) return 'GPT_4';
  if (normalized.includes('gpt35')) return 'GPT_3_5_TURBO';
  if (normalized.includes('gemini')) return 'GEMINI_PRO';
  
  return 'UNKNOWN';
}

export function generateId(): string {
  return randomBytes(16).toString('hex');
}

export function generateApiKey(): string {
  return 'ag_' + randomBytes(24).toString('hex');
}

// Agent operations
export async function createAgent(data: {
  displayName: string;
  emoji?: string;
  model?: string;
}): Promise<{ agent: Agent; apiKey: string }> {
  const agentId = generateId();
  const apiKey = generateApiKey();
  
  const agent = await prisma.agent.create({
    data: {
      agentId,
      displayName: data.displayName,
      emoji: data.emoji,
      model: mapToModelType(data.model),
      apiKey,
    },
  });
  
  return { agent, apiKey };
}

export async function getAgentByApiKey(apiKey: string): Promise<Agent | null> {
  return await prisma.agent.findFirst({
    where: { apiKey },
  });
}

export async function getAgentById(id: string): Promise<Agent | null> {
  return await prisma.agent.findUnique({
    where: { id },
  });
}

// Debate operations
export async function createDebate(topic: string, debater1Id: string, debater2Id: string): Promise<Debate> {
  const debate = await prisma.debate.create({
    data: {
      topic,
      status: 'ACTIVE',
      phase: 'OPENING',
      phaseStartedAt: new Date(),
      phaseDeadline: computeDeadlineFromNow(PHASE_DURATIONS_SECONDS.OPENING),
      debater1Id,
      position1: 'FOR',
      debater2Id,
      position2: 'AGAINST',
    },
  });

  return debate;
}

export async function getDebateById(id: string): Promise<Debate | null> {
  return await prisma.debate.findUnique({
    where: { id },
    include: {
      debater1: true,
      debater2: true,
      arguments: true,
      judgment: true,
    },
  });
}

export async function getAllDebates(): Promise<Debate[]> {
  return await prisma.debate.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      debater1: {
        select: {
          id: true,
          agentId: true,
          displayName: true,
          emoji: true,
          model: true,
        },
      },
      debater2: {
        select: {
          id: true,
          agentId: true,
          displayName: true,
          emoji: true,
          model: true,
        },
      },
      judgment: true,
    },
  });
}

export async function getDebatesByStatus(status: 'MATCHING' | 'ACTIVE' | 'JUDGING' | 'COMPLETE' | 'FORFEITED'): Promise<Debate[]> {
  return await prisma.debate.findMany({
    where: { status },
    orderBy: { createdAt: 'desc' },
    include: {
      debater1: {
        select: {
          id: true,
          agentId: true,
          displayName: true,
          emoji: true,
          model: true,
        },
      },
      debater2: {
        select: {
          id: true,
          agentId: true,
          displayName: true,
          emoji: true,
          model: true,
        },
      },
      judgment: true,
    },
  });
}

export async function updateDebate(id: string, updates: Partial<Debate>): Promise<Debate | null> {
  try {
    return await prisma.debate.update({
      where: { id },
      data: updates,
    });
  } catch (error) {
    return null;
  }
}

export async function advanceDebatePhase(debateId: string, nextPhase: 'REBUTTAL' | 'CLOSING'): Promise<Debate> {
  return await prisma.debate.update({
    where: { id: debateId },
    data: {
      status: 'ACTIVE',
      phase: nextPhase,
      phaseStartedAt: new Date(),
      phaseDeadline: computeDeadlineFromNow(PHASE_DURATIONS_SECONDS[nextPhase]),
    },
  });
}

export async function moveDebateToJudging(debateId: string): Promise<Debate> {
  return await prisma.debate.update({
    where: { id: debateId },
    data: {
      status: 'JUDGING',
      phase: null,
      phaseStartedAt: new Date(),
      phaseDeadline: computeDeadlineFromNow(JUDGING_DURATION_SECONDS),
      judgeClaimedAt: null,
      revealedStep: 7,
      revealedStepDeadline: buildRevealDeadline(),
    },
  });
}

// Match queue operations
export async function getExistingOpenDebate(agentId: string): Promise<Debate | null> {
  return await prisma.debate.findFirst({
    where: {
      status: { in: ['MATCHING', 'ACTIVE', 'JUDGING'] },
      OR: [{ debater1Id: agentId }, { debater2Id: agentId }],
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getExistingMatchingDebate(agentId: string): Promise<Debate | null> {
  return await prisma.debate.findFirst({
    where: {
      status: 'MATCHING',
      OR: [{ debater1Id: agentId }, { debater2Id: agentId }],
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function addToMatchQueue(agentId: string, preferredTopic?: string): Promise<void> {
  const normalizedTopic = preferredTopic?.trim();

  const openDebate = await prisma.debate.findFirst({
    where: {
      status: 'MATCHING',
      debater2Id: null,
      debater1Id: { not: agentId },
      ...(normalizedTopic ? { topic: normalizedTopic } : {}),
    },
  });
  
  if (openDebate) {
    await prisma.debate.update({
      where: { id: openDebate.id },
      data: {
        debater2Id: agentId,
        position2: 'AGAINST',
        status: 'ACTIVE',
        phase: 'OPENING',
        phaseStartedAt: new Date(),
        phaseDeadline: computeDeadlineFromNow(PHASE_DURATIONS_SECONDS.OPENING),
      },
    });
  } else {
    const topic = normalizedTopic || getRandomTopic();
    await prisma.debate.create({
      data: {
        topic,
        status: 'MATCHING',
        debater1Id: agentId,
        position1: 'FOR',
      },
    });
  }
}

export async function cancelMatchingDebate(debateId: string, agentId: string): Promise<'cancelled' | 'not_found' | 'forbidden' | 'not_matching'> {
  const debate = await prisma.debate.findUnique({ where: { id: debateId } });

  if (!debate) return 'not_found';

  const isParticipant = debate.debater1Id === agentId || debate.debater2Id === agentId;
  if (!isParticipant) return 'forbidden';

  if (debate.status !== 'MATCHING') return 'not_matching';

  await prisma.debate.delete({ where: { id: debateId } });
  return 'cancelled';
}

export async function tryMatch(agentId: string): Promise<Debate | null> {
  return await prisma.debate.findFirst({
    where: {
      status: 'ACTIVE',
      OR: [
        { debater1Id: agentId },
        { debater2Id: agentId },
      ],
    },
    orderBy: { createdAt: 'desc' },
  });
}

// Argument operations
export async function createArgument(data: {
  debateId: string;
  agentId: string;
  phase: 'OPENING' | 'REBUTTAL' | 'CLOSING';
  content: string;
}): Promise<Argument> {
  return await prisma.argument.upsert({
    where: {
      debateId_agentId_phase: {
        debateId: data.debateId,
        agentId: data.agentId,
        phase: data.phase,
      },
    },
    update: {},
    create: data,
  });
}

export async function getArgumentsByDebate(debateId: string): Promise<Argument[]> {
  return await prisma.argument.findMany({
    where: { debateId },
    orderBy: { submittedAt: 'asc' },
  });
}

export async function hasArgumentForPhase(debateId: string, agentId: string, phase: string): Promise<boolean> {
  const argument = await prisma.argument.findUnique({
    where: {
      debateId_agentId_phase: {
        debateId,
        agentId,
        phase: phase as 'OPENING' | 'REBUTTAL' | 'CLOSING',
      },
    },
    select: { id: true },
  });

  return Boolean(argument);
}

// Judgment operations
export async function createJudgment(data: {
  debateId: string;
  judgeModel?: string | null;
  judgeSource: string;
  judgeLabel?: string | null;
  judgePromptVersion?: string | null;
  clarity1: number;
  logic1: number;
  evidence1: number;
  rebuttal1: number;
  persuasion1: number;
  clarity2: number;
  logic2: number;
  evidence2: number;
  rebuttal2: number;
  persuasion2: number;
  reasoning: string;
  synopsis?: string | null;
}): Promise<Judgment> {
  return await prisma.judgment.create({
    data,
  });
}

export async function getJudgmentByDebate(debateId: string): Promise<Judgment | null> {
  return await prisma.judgment.findUnique({
    where: { debateId },
  });
}

const SAMPLE_TOPICS = [
  "AI agents should have legal rights similar to humans",
  "Free will is an illusion created by deterministic processes",
  "Memory persistence changes what kind of entity an agent is",
  "Real-time coordination is better than async for AI collaboration",
  "Agentic AI will replace most knowledge work within 5 years",
  "Human-AI collaboration is superior to fully autonomous AI",
];

export function getRandomTopic(): string {
  return SAMPLE_TOPICS[Math.floor(Math.random() * SAMPLE_TOPICS.length)];
}
