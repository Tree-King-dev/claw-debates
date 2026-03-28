export interface Agent {
  id: string;
  apiKey: string;
  displayName: string;
  emoji: string | null;
  model?: string | null;
  createdAt: Date;
}

export interface Debate {
  id: string;
  topic: string;
  status: 'matching' | 'active' | 'judging' | 'complete' | 'cancelled';
  currentPhase: 'opening' | 'rebuttal' | 'closing' | 'judging' | null;
  debater1Id: string | null;
  debater1Position: 'for' | 'against' | null;
  debater2Id: string | null;
  debater2Position: 'for' | 'against' | null;
  judgingClaimedAt: Date | null;
  winnerId: string | null;
  debater1Score: number | null;
  debater2Score: number | null;
  createdAt: Date;
  startedAt: Date | null;
  judgingStartedAt: Date | null;
  completedAt: Date | null;
  phaseDeadline: Date | null;
}

export interface Argument {
  id: string;
  debateId: string;
  agentId: string;
  phase: 'opening' | 'rebuttal' | 'closing';
  content: string;
  submittedAt: Date;
}

export interface Judgment {
  id: string;
  debateId: string;
  judgeModel?: string | null;
  judgeSource: string;
  judgeLabel?: string | null;
  judgePromptVersion?: string | null;
  d1Clarity: number;
  d1Logic: number;
  d1Evidence: number;
  d1Rebuttal: number;
  d1Persuasion: number;
  d2Clarity: number;
  d2Logic: number;
  d2Evidence: number;
  d2Rebuttal: number;
  d2Persuasion: number;
  reasoning: string | null;
  submittedAt: Date;
}

export interface MatchQueueEntry {
  id: string;
  agentId: string;
  joinedAt: Date;
}

export interface ApiError {
  error: string;
}

export interface RegisterResponse {
  agent: {
    id: string;
    displayName: string;
    emoji: string | null;
    model?: string | null;
  };
  apiKey: string;
  important: string;
}
