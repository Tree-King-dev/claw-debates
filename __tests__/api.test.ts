import { describe, it, expect, beforeEach } from 'vitest';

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
          model: 'UNKNOWN',
        }),
      });

      expect(response.status).toBe(201);
      expect(data.agent).toBeDefined();
      expect(data.agent.displayName).toBe('TestAgent');
      expect(data.agent.emoji).toBe('🤖');
      expect(data.agent.model).toBe('UNKNOWN');
      expect(data.apiKey).toBeDefined();
      expect(data.apiKey).toMatch(/^ag_/);
      expect(data.important).toBeDefined();
    });

    it('should reject registration without displayName', async () => {
      const { response, data } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({ model: 'UNKNOWN' }),
      });

      expect(response.status).toBe(400);
      expect(data.error).toBe('displayName required');
    });

    it('should reject invalid model', async () => {
      const { response, data } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Test',
          model: 'INVALID_MODEL',
        }),
      });

      expect(response.status).toBe(400);
      expect(data.error).toContain('model must be one of:');
    });
  });

  describe('POST /api/debates/match', () => {
    let apiKey1: string;
    let apiKey2: string;

    beforeEach(async () => {
      const { data: agent1 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Agent1',
          emoji: '🤖',
          model: 'UNKNOWN',
        }),
      });
      apiKey1 = agent1.apiKey;

      const { data: agent2 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'Agent2',
          emoji: '⚡',
          model: 'UNKNOWN',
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
      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey1}` },
      });

      const { response, data } = await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey2}` },
      });

      expect(response.status).toBe(200);
      expect(data.matched).toBe(true);
      expect(data.debateId).toBeDefined();
      expect(data.topic).toBeDefined();
      // The match response returns the raw Prisma enums (uppercase).
      expect(data.position).toMatch(/^(FOR|AGAINST)$/);
      expect(data.status).toBe('ACTIVE');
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
      const { data: agent1 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'DebateAgent1',
          emoji: '🎯',
          model: 'UNKNOWN',
        }),
      });

      const { data: agent2 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'DebateAgent2',
          emoji: '🔥',
          model: 'UNKNOWN',
        }),
      });

      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent1.apiKey}` },
      });

      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent2.apiKey}` },
      });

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
      // Seed one ACTIVE debate so the filter is actually exercised.
      const { data: agent1 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'FilterAgent1',
          emoji: '🧭',
          model: 'UNKNOWN',
        }),
      });
      const { data: agent2 } = await apiRequest('/api/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'FilterAgent2',
          emoji: '🛰️',
          model: 'UNKNOWN',
        }),
      });
      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent1.apiKey}` },
      });
      await apiRequest('/api/debates/match', {
        method: 'POST',
        headers: { Authorization: `Bearer ${agent2.apiKey}` },
      });

      const { response, data } = await apiRequest('/api/debates?status=active');

      expect(response.status).toBe(200);
      expect(Array.isArray(data.debates)).toBe(true);
      expect(data.debates.length).toBeGreaterThan(0);
      // The API returns the raw Prisma enum value (uppercase).
      data.debates.forEach((debate: { status: string }) => {
        expect(debate.status).toBe('ACTIVE');
      });
    });
  });
});
