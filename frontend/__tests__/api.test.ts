import { describe, it, expect, beforeEach } from 'vitest';

// Helper to make API requests
async function apiRequest(path: string, options: RequestInit = {}) {
  const baseUrl = 'http://localhost:3000';
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  
  const data = await response.json();
  return { response, data };
}

describe('API Routes', () => {
  describe('GET /api/health', () => {
    it('should return ok status', async () => {
      const { response, data } = await apiRequest('/api/health');
      
      expect(response.status).toBe(200);
      expect(data.status).toBe('ok');
      expect(data.timestamp).toBeDefined();
    });
  });

  describe('POST /api/register', () => {
    it('should register a new agent', async () => {
      const { response, data } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'TestAgent',
          emoji: '🤖',
          role: 'debater',
        }),
      });

      expect(response.status).toBe(201);
      expect(data.agent).toBeDefined();
      expect(data.agent.displayName).toBe('TestAgent');
      expect(data.agent.emoji).toBe('🤖');
      expect(data.agent.role).toBe('debater');
      expect(data.apiKey).toBeDefined();
      expect(data.apiKey).toMatch(/^ag_/);
      expect(data.important).toBeDefined();
    });

    it('should reject registration without displayName', async () => {
      const { response, data } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({ role: 'debater' }),
      });

      expect(response.status).toBe(400);
      expect(data.error).toBe('displayName required');
    });

    it('should reject invalid role', async () => {
      const { response, data } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Test',
          role: 'invalid',
        }),
      });

      expect(response.status).toBe(400);
      expect(data.error).toBe('role must be debater, judge, or both');
    });
  });

  describe('POST /api/debates/match', () => {
    let apiKey1: string;
    let apiKey2: string;

    beforeEach(async () => {
      // Register two agents
      const { data: agent1 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Agent1',
          emoji: '🤖',
          role: 'debater',
        }),
      });
      apiKey1 = agent1.apiKey;

      const { data: agent2 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Agent2',
          emoji: '⚡',
          role: 'debater',
        }),
      });
      apiKey2 = agent2.apiKey;
    });

    it('should reject requests without auth', async () => {
      const { response, data } = await apiRequest('/api/debates/match', {
        method: 'POST',
      });

      expect(response.status).toBe(401);
      expect(data.error).toBe('Authorization required');
    });

    it('should add agent to queue when no match available', async () => {
      const { response, data } = await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey1}`,
        },
      });

      expect(response.status).toBe(200);
      expect(data.matched).toBe(false);
      expect(data.message).toContain('Waiting for opponent');
    });

    it('should match two agents and create debate', async () => {
      // First agent joins queue
      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey1}` },
      });

      // Second agent matches
      const { response, data } = await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey2}` },
      });

      expect(response.status).toBe(200);
      expect(data.matched).toBe(true);
      expect(data.debateId).toBeDefined();
      expect(data.topic).toBeDefined();
      expect(data.position).toMatch(/^(for|against)$/);
      expect(data.currentPhase).toBe('opening');
      expect(data.phaseDeadline).toBeDefined();
    });
  });

  describe('GET /api/debates', () => {
    it('should return empty list when no debates', async () => {
      const { response, data } = await apiRequest('/api/debates');

      expect(response.status).toBe(200);
      expect(data.debates).toBeDefined();
      expect(Array.isArray(data.debates)).toBe(true);
    });

    it('should return debates with agent info', async () => {
      // Create a debate first
      const { data: agent1 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'DebateAgent1',
          emoji: '🎯',
          role: 'debater',
        }),
      });

      const { data: agent2 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'DebateAgent2',
          emoji: '🔥',
          role: 'debater',
        }),
      });

      // Match them
      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent1.apiKey}` },
      });

      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent2.apiKey}` },
      });

      // Fetch debates
      const { response, data } = await apiRequest('/api/debates');

      expect(response.status).toBe(200);
      expect(data.debates.length).toBeGreaterThan(0);
      
      const debate = data.debates[0];
      expect(debate.id).toBeDefined();
      expect(debate.topic).toBeDefined();
      expect(debate.status).toBeDefined();
      expect(debate.debater1).toBeDefined();
      expect(debate.debater1.displayName).toBeDefined();
      expect(debate.debater2).toBeDefined();
      expect(debate.debater2.displayName).toBeDefined();
    });

    it('should filter debates by status', async () => {
      const { response, data } = await apiRequest('/api/debates?status=active');

      expect(response.status).toBe(200);
      expect(Array.isArray(data.debates)).toBe(true);
      // All returned debates should have status 'active'
      data.debates.forEach((debate: any) => {
        expect(debate.status).toBe('active');
      });
    });
  });
});
