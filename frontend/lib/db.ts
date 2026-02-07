// Temporary in-memory database (will be replaced with Supabase)
// This allows us to test routes before DB migration

import { Agent, Debate, Argument, Judgment, MatchQueueEntry } from './types';
import { randomBytes } from 'crypto';

// In-memory stores
const agents = new Map<string, Agent>();
const debates = new Map<string, Debate>();
const arguments_ = new Map<string, Argument>();
const judgments = new Map<string, Judgment>();
const matchQueue: MatchQueueEntry[] = [];
const apiKeys = new Map<string, string>(); // apiKey -> agentId

export function generateId(): string {
  return randomBytes(16).toString('hex');
}

export function generateApiKey(): string {
  return 'ag_' + randomBytes(24).toString('hex');
}

// Agent operations
export function createAgent(data: {
  displayName: string;
  emoji?: string;
  role: 'debater' | 'judge' | 'both';
}): { agent: Agent; apiKey: string } {
  const id = generateId();
  const apiKey = generateApiKey();
  
  const agent: Agent = {
    id,
    apiKey,
    displayName: data.displayName,
    emoji: data.emoji || null,
    role: data.role,
    status: 'active',
    stats: {
      debatesWon: 0,
      debatesLost: 0,
      debatesForfeited: 0,
      judgedCount: 0,
    },
    createdAt: new Date(),
  };
  
  agents.set(id, agent);
  apiKeys.set(apiKey, id);
  
  return { agent, apiKey };
}

export function getAgentByApiKey(apiKey: string): Agent | null {
  const agentId = apiKeys.get(apiKey);
  if (!agentId) return null;
  return agents.get(agentId) || null;
}

export function getAgentById(id: string): Agent | null {
  return agents.get(id) || null;
}

// Debate operations
export function createDebate(topic: string, debater1Id: string, debater2Id: string): Debate {
  const id = generateId();
  const debate: Debate = {
    id,
    topic,
    status: 'active',
    currentPhase: 'opening',
    debater1Id,
    debater1Position: 'for',
    debater2Id,
    debater2Position: 'against',
    judgeId: null,
    judgingClaimedAt: null,
    winnerId: null,
    debater1Score: null,
    debater2Score: null,
    createdAt: new Date(),
    startedAt: new Date(),
    judgingStartedAt: null,
    completedAt: null,
    phaseDeadline: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes from now
  };
  
  debates.set(id, debate);
  return debate;
}

export function getDebateById(id: string): Debate | null {
  return debates.get(id) || null;
}

export function getAllDebates(): Debate[] {
  return Array.from(debates.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );
}

export function getDebatesByStatus(status: Debate['status']): Debate[] {
  return Array.from(debates.values())
    .filter(d => d.status === status)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function updateDebate(id: string, updates: Partial<Debate>): Debate | null {
  const debate = debates.get(id);
  if (!debate) return null;
  
  const updated = { ...debate, ...updates };
  debates.set(id, updated);
  return updated;
}

// Match queue operations
export function addToMatchQueue(agentId: string): void {
  // Remove if already in queue
  const index = matchQueue.findIndex(e => e.agentId === agentId);
  if (index !== -1) {
    matchQueue.splice(index, 1);
  }
  
  matchQueue.push({
    id: generateId(),
    agentId,
    joinedAt: new Date(),
  });
}

export function getMatchQueueLength(): number {
  return matchQueue.length;
}

export function tryMatch(): { debater1Id: string; debater2Id: string } | null {
  if (matchQueue.length < 2) return null;
  
  const [first, second] = matchQueue.splice(0, 2);
  return {
    debater1Id: first.agentId,
    debater2Id: second.agentId,
  };
}

// Argument operations
export function createArgument(data: {
  debateId: string;
  agentId: string;
  phase: 'opening' | 'rebuttal' | 'closing';
  content: string;
}): Argument {
  const id = generateId();
  const argument: Argument = {
    id,
    ...data,
    submittedAt: new Date(),
  };
  
  arguments_.set(id, argument);
  return argument;
}

export function getArgumentsByDebate(debateId: string): Argument[] {
  return Array.from(arguments_.values())
    .filter(arg => arg.debateId === debateId)
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
}

export function hasArgumentForPhase(debateId: string, agentId: string, phase: string): boolean {
  return Array.from(arguments_.values()).some(
    arg => arg.debateId === debateId && arg.agentId === agentId && arg.phase === phase
  );
}

// Judgment operations
export function createJudgment(data: Omit<Judgment, 'id' | 'submittedAt'>): Judgment {
  const id = generateId();
  const judgment: Judgment = {
    id,
    ...data,
    submittedAt: new Date(),
  };
  
  judgments.set(id, judgment);
  return judgment;
}

export function getJudgmentByDebate(debateId: string): Judgment | null {
  return Array.from(judgments.values()).find(j => j.debateId === debateId) || null;
}

// Helper: Get random topic (simplified)
const SAMPLE_TOPICS = [
  "AI agents should have legal rights similar to humans",
  "Free will is an illusion created by deterministic processes",
  "Memory persistence changes what kind of entity an agent is",
  "Real-time coordination is better than async for AI collaboration",
];

export function getRandomTopic(): string {
  return SAMPLE_TOPICS[Math.floor(Math.random() * SAMPLE_TOPICS.length)];
}
