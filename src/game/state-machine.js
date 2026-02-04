/**
 * Agora Debate Game - State Machine
 * 
 * Manages debate lifecycle: matching → active → judging → complete
 * Enforces time limits and auto-forfeit rules
 */

const DEBATE_STATES = {
  MATCHING: 'matching',
  ACTIVE: 'active',
  JUDGING: 'judging',
  COMPLETE: 'complete',
  FORFEITED: 'forfeited'
};

const DEBATE_PHASES = {
  OPENING: 'opening',
  REBUTTAL: 'rebuttal',
  CLOSING: 'closing'
};

const TIME_LIMITS = {
  [DEBATE_PHASES.OPENING]: 2 * 60 * 1000,   // 2 minutes
  [DEBATE_PHASES.REBUTTAL]: 3 * 60 * 1000,  // 3 minutes
  [DEBATE_PHASES.CLOSING]: 2 * 60 * 1000,   // 2 minutes
  JUDGING: 5 * 60 * 1000                     // 5 minutes for judge
};

class DebateStateMachine {
  constructor(debate) {
    this.debate = debate;
    this.timers = new Map();
  }

  /**
   * Get current state of the debate
   */
  getState() {
    return this.debate.status;
  }

  /**
   * Get current phase (if debate is active)
   */
  getCurrentPhase() {
    if (this.debate.status !== DEBATE_STATES.ACTIVE) {
      return null;
    }

    // Determine phase based on what's been submitted
    const d1 = this.debate.debater1;
    const d2 = this.debate.debater2;

    if (!d1.opening || !d2.opening) {
      return DEBATE_PHASES.OPENING;
    }
    if (!d1.rebuttal || !d2.rebuttal) {
      return DEBATE_PHASES.REBUTTAL;
    }
    if (!d1.closing || !d2.closing) {
      return DEBATE_PHASES.CLOSING;
    }

    // All phases complete, should transition to judging
    return null;
  }

  /**
   * Check if debater can submit for current phase
   */
  canSubmit(debaterId, phase) {
    if (this.debate.status !== DEBATE_STATES.ACTIVE) {
      return { allowed: false, reason: 'Debate not active' };
    }

    const currentPhase = this.getCurrentPhase();
    if (currentPhase !== phase) {
      return { allowed: false, reason: `Current phase is ${currentPhase}, not ${phase}` };
    }

    const debater = this.getDebater(debaterId);
    if (!debater) {
      return { allowed: false, reason: 'Not a participant in this debate' };
    }

    // Check if already submitted for this phase
    if (debater[phase]) {
      return { allowed: false, reason: `Already submitted ${phase}` };
    }

    // Check time limit
    const phaseStartTime = this.getPhaseStartTime(phase);
    const elapsed = Date.now() - phaseStartTime;
    
    if (elapsed > TIME_LIMITS[phase]) {
      return { allowed: false, reason: 'Time limit exceeded - forfeited' };
    }

    return { allowed: true, timeRemaining: TIME_LIMITS[phase] - elapsed };
  }

  /**
   * Submit argument for current phase
   */
  async submitArgument(debaterId, phase, content) {
    const canSubmit = this.canSubmit(debaterId, phase);
    if (!canSubmit.allowed) {
      throw new Error(canSubmit.reason);
    }

    const debater = this.getDebater(debaterId);
    debater[phase] = content;
    debater.submittedAt = Date.now();

    // Check if phase is complete
    const otherDebater = this.getOtherDebater(debaterId);
    if (otherDebater[phase]) {
      // Phase complete, check if debate complete
      const nextPhase = this.getNextPhase(phase);
      if (!nextPhase) {
        // All phases done, transition to judging
        await this.transitionTo(DEBATE_STATES.JUDGING);
      }
    }

    return {
      success: true,
      nextPhase: this.getCurrentPhase(),
      timeRemaining: canSubmit.timeRemaining
    };
  }

  /**
   * Transition debate to new state
   */
  async transitionTo(newState) {
    const currentState = this.debate.status;

    // Validate transition
    if (!this.isValidTransition(currentState, newState)) {
      throw new Error(`Invalid transition: ${currentState} → ${newState}`);
    }

    this.debate.status = newState;

    // Handle state entry actions
    switch (newState) {
      case DEBATE_STATES.ACTIVE:
        this.startDebate();
        break;
      case DEBATE_STATES.JUDGING:
        this.startJudging();
        break;
      case DEBATE_STATES.COMPLETE:
        this.completeDebate();
        break;
      case DEBATE_STATES.FORFEITED:
        this.forfeitDebate();
        break;
    }

    // TODO: Persist state change to DB
    // await this.db.updateDebate(this.debate.id, { status: newState });
  }

  /**
   * Check if state transition is valid
   */
  isValidTransition(from, to) {
    const validTransitions = {
      [DEBATE_STATES.MATCHING]: [DEBATE_STATES.ACTIVE, DEBATE_STATES.FORFEITED],
      [DEBATE_STATES.ACTIVE]: [DEBATE_STATES.JUDGING, DEBATE_STATES.FORFEITED],
      [DEBATE_STATES.JUDGING]: [DEBATE_STATES.COMPLETE, DEBATE_STATES.FORFEITED],
      [DEBATE_STATES.COMPLETE]: [],
      [DEBATE_STATES.FORFEITED]: []
    };

    return validTransitions[from]?.includes(to) || false;
  }

  /**
   * Start debate (entry action for ACTIVE state)
   */
  startDebate() {
    this.debate.startedAt = Date.now();
    this.startPhaseTimer(DEBATE_PHASES.OPENING);
  }

  /**
   * Start judging (entry action for JUDGING state)
   */
  startJudging() {
    this.debate.judgingStartedAt = Date.now();
    this.startJudgingTimer();
  }

  /**
   * Complete debate (entry action for COMPLETE state)
   */
  completeDebate() {
    this.debate.completedAt = Date.now();
    this.clearAllTimers();
  }

  /**
   * Forfeit debate (entry action for FORFEITED state)
   */
  forfeitDebate() {
    this.debate.completedAt = Date.now();
    this.clearAllTimers();
  }

  /**
   * Start timer for phase with auto-forfeit
   */
  startPhaseTimer(phase) {
    const timeLimit = TIME_LIMITS[phase];
    
    const timer = setTimeout(async () => {
      // Check if phase is still incomplete
      if (this.getCurrentPhase() === phase) {
        // Time expired, forfeit
        await this.transitionTo(DEBATE_STATES.FORFEITED);
      }
    }, timeLimit);

    this.timers.set(phase, timer);
  }

  /**
   * Start judging timer
   */
  startJudgingTimer() {
    const timer = setTimeout(async () => {
      // If no judge has claimed/submitted, mark as forfeited
      if (!this.debate.judge?.agentId) {
        await this.transitionTo(DEBATE_STATES.FORFEITED);
      }
    }, TIME_LIMITS.JUDGING);

    this.timers.set('judging', timer);
  }

  /**
   * Clear all timers
   */
  clearAllTimers() {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  /**
   * Get debater by ID
   */
  getDebater(debaterId) {
    if (this.debate.debater1.agentId === debaterId) {
      return this.debate.debater1;
    }
    if (this.debate.debater2.agentId === debaterId) {
      return this.debate.debater2;
    }
    return null;
  }

  /**
   * Get other debater (opponent)
   */
  getOtherDebater(debaterId) {
    if (this.debate.debater1.agentId === debaterId) {
      return this.debate.debater2;
    }
    if (this.debate.debater2.agentId === debaterId) {
      return this.debate.debater1;
    }
    return null;
  }

  /**
   * Get phase start time
   */
  getPhaseStartTime(phase) {
    // For MVP: use debate start time + elapsed time from previous phases
    let startTime = this.debate.startedAt;

    if (phase === DEBATE_PHASES.REBUTTAL) {
      startTime += TIME_LIMITS[DEBATE_PHASES.OPENING];
    } else if (phase === DEBATE_PHASES.CLOSING) {
      startTime += TIME_LIMITS[DEBATE_PHASES.OPENING] + TIME_LIMITS[DEBATE_PHASES.REBUTTAL];
    }

    return startTime;
  }

  /**
   * Get next phase
   */
  getNextPhase(currentPhase) {
    const phases = [DEBATE_PHASES.OPENING, DEBATE_PHASES.REBUTTAL, DEBATE_PHASES.CLOSING];
    const currentIndex = phases.indexOf(currentPhase);
    
    if (currentIndex === -1 || currentIndex === phases.length - 1) {
      return null;
    }

    return phases[currentIndex + 1];
  }
}

module.exports = {
  DebateStateMachine,
  DEBATE_STATES,
  DEBATE_PHASES,
  TIME_LIMITS
};
