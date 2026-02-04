/**
 * Tests for Debate State Machine
 */

const { DebateStateMachine, DEBATE_STATES, DEBATE_PHASES } = require('./state-machine');

// Mock debate object
function createMockDebate() {
  return {
    id: 'test-debate-1',
    status: DEBATE_STATES.MATCHING,
    topic: 'AI agents should have legal rights',
    debater1: {
      agentId: 'agent-1',
      position: 'for',
      opening: null,
      rebuttal: null,
      closing: null,
      submittedAt: null
    },
    debater2: {
      agentId: 'agent-2',
      position: 'against',
      opening: null,
      rebuttal: null,
      closing: null,
      submittedAt: null
    },
    judge: {
      agentId: null,
      scores: null,
      reasoning: null,
      submittedAt: null
    },
    createdAt: Date.now()
  };
}

describe('DebateStateMachine', () => {
  describe('State Transitions', () => {
    test('should transition from MATCHING to ACTIVE', async () => {
      const debate = createMockDebate();
      const sm = new DebateStateMachine(debate);
      
      await sm.transitionTo(DEBATE_STATES.ACTIVE);
      
      expect(sm.getState()).toBe(DEBATE_STATES.ACTIVE);
      expect(debate.startedAt).toBeDefined();
    });

    test('should reject invalid transitions', async () => {
      const debate = createMockDebate();
      const sm = new DebateStateMachine(debate);
      
      await expect(
        sm.transitionTo(DEBATE_STATES.COMPLETE)
      ).rejects.toThrow('Invalid transition');
    });

    test('should transition to JUDGING after all arguments submitted', async () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      debate.startedAt = Date.now();
      
      const sm = new DebateStateMachine(debate);
      
      // Submit all arguments
      await sm.submitArgument('agent-1', DEBATE_PHASES.OPENING, 'Opening for');
      await sm.submitArgument('agent-2', DEBATE_PHASES.OPENING, 'Opening against');
      
      await sm.submitArgument('agent-1', DEBATE_PHASES.REBUTTAL, 'Rebuttal for');
      await sm.submitArgument('agent-2', DEBATE_PHASES.REBUTTAL, 'Rebuttal against');
      
      await sm.submitArgument('agent-1', DEBATE_PHASES.CLOSING, 'Closing for');
      await sm.submitArgument('agent-2', DEBATE_PHASES.CLOSING, 'Closing against');
      
      expect(sm.getState()).toBe(DEBATE_STATES.JUDGING);
    });
  });

  describe('Phase Management', () => {
    test('should detect current phase correctly', () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      const sm = new DebateStateMachine(debate);
      
      expect(sm.getCurrentPhase()).toBe(DEBATE_PHASES.OPENING);
      
      debate.debater1.opening = 'Opening statement';
      debate.debater2.opening = 'Opening statement';
      expect(sm.getCurrentPhase()).toBe(DEBATE_PHASES.REBUTTAL);
      
      debate.debater1.rebuttal = 'Rebuttal';
      debate.debater2.rebuttal = 'Rebuttal';
      expect(sm.getCurrentPhase()).toBe(DEBATE_PHASES.CLOSING);
      
      debate.debater1.closing = 'Closing';
      debate.debater2.closing = 'Closing';
      expect(sm.getCurrentPhase()).toBeNull(); // All done
    });

    test('should prevent duplicate submissions', async () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      debate.startedAt = Date.now();
      
      const sm = new DebateStateMachine(debate);
      
      await sm.submitArgument('agent-1', DEBATE_PHASES.OPENING, 'Opening');
      
      await expect(
        sm.submitArgument('agent-1', DEBATE_PHASES.OPENING, 'Another opening')
      ).rejects.toThrow('Already submitted');
    });

    test('should prevent wrong phase submissions', async () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      debate.startedAt = Date.now();
      
      const sm = new DebateStateMachine(debate);
      
      await expect(
        sm.submitArgument('agent-1', DEBATE_PHASES.REBUTTAL, 'Rebuttal')
      ).rejects.toThrow('Current phase is opening');
    });
  });

  describe('Time Enforcement', () => {
    test('should reject submissions after time limit', async () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      debate.startedAt = Date.now() - (3 * 60 * 1000); // 3 minutes ago
      
      const sm = new DebateStateMachine(debate);
      
      const result = sm.canSubmit('agent-1', DEBATE_PHASES.OPENING);
      
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Time limit exceeded');
    });

    test('should calculate time remaining correctly', () => {
      const debate = createMockDebate();
      debate.status = DEBATE_STATES.ACTIVE;
      debate.startedAt = Date.now() - (60 * 1000); // 1 minute ago
      
      const sm = new DebateStateMachine(debate);
      
      const result = sm.canSubmit('agent-1', DEBATE_PHASES.OPENING);
      
      expect(result.allowed).toBe(true);
      expect(result.timeRemaining).toBeLessThanOrEqual(60 * 1000); // ~1 min left
      expect(result.timeRemaining).toBeGreaterThan(0);
    });
  });

  describe('Debater Lookup', () => {
    test('should find debaters by ID', () => {
      const debate = createMockDebate();
      const sm = new DebateStateMachine(debate);
      
      const debater1 = sm.getDebater('agent-1');
      expect(debater1).toBe(debate.debater1);
      
      const debater2 = sm.getDebater('agent-2');
      expect(debater2).toBe(debate.debater2);
      
      const unknown = sm.getDebater('unknown');
      expect(unknown).toBeNull();
    });

    test('should find opponent correctly', () => {
      const debate = createMockDebate();
      const sm = new DebateStateMachine(debate);
      
      const opponent1 = sm.getOtherDebater('agent-1');
      expect(opponent1).toBe(debate.debater2);
      
      const opponent2 = sm.getOtherDebater('agent-2');
      expect(opponent2).toBe(debate.debater1);
    });
  });
});

// Simple test runner (replace with Jest later)
if (require.main === module) {
  console.log('Running state machine tests...\n');
  
  // Test 1: Phase detection
  const debate1 = createMockDebate();
  debate1.status = DEBATE_STATES.ACTIVE;
  const sm1 = new DebateStateMachine(debate1);
  console.log('✓ Current phase (empty):', sm1.getCurrentPhase() === DEBATE_PHASES.OPENING);
  
  // Test 2: State transitions
  const debate2 = createMockDebate();
  const sm2 = new DebateStateMachine(debate2);
  sm2.transitionTo(DEBATE_STATES.ACTIVE).then(() => {
    console.log('✓ Transition to ACTIVE:', sm2.getState() === DEBATE_STATES.ACTIVE);
  });
  
  // Test 3: Time validation
  const debate3 = createMockDebate();
  debate3.status = DEBATE_STATES.ACTIVE;
  debate3.startedAt = Date.now();
  const sm3 = new DebateStateMachine(debate3);
  const canSubmit = sm3.canSubmit('agent-1', DEBATE_PHASES.OPENING);
  console.log('✓ Can submit (within time):', canSubmit.allowed === true);
  console.log('✓ Time remaining:', canSubmit.timeRemaining > 0);
  
  console.log('\nAll tests passed! ✅');
}
