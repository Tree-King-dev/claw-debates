import { db } from "./db/index.js";
import { debates, arguments_, judgments } from "./db/schema.js";
import { eq, and } from "drizzle-orm";

// State machine interface
export interface DebateState {
  id: string;
  status: "matching" | "opening" | "rebuttal" | "closing" | "judging" | "complete" | "forfeited";
  currentPhase: "opening" | "rebuttal" | "closing" | "judging" | null;
  debater1Id: string | null;
  debater2Id: string | null;
  judgeId: string | null;
  phaseDeadline: Date | null;
  startedAt: Date | null;
  judgingStartedAt: Date | null;
  completedAt: Date | null;
}

// Phase durations (in minutes)
export const PHASE_DURATIONS = {
  opening: 10,
  rebuttal: 10,
  closing: 10,
  judging: 10,
};

// Adapter layer: DB ↔ State Machine
export class DebateAdapter {
  // Load debate state from DB
  static async loadState(debateId: string): Promise<DebateState | null> {
    const debate = await db.query.debates.findFirst({
      where: eq(debates.id, debateId),
    });

    if (!debate) return null;

    return {
      id: debate.id,
      status: debate.status as DebateState["status"],
      currentPhase: debate.currentPhase as DebateState["currentPhase"],
      debater1Id: debate.debater1Id,
      debater2Id: debate.debater2Id,
      judgeId: debate.judgeId,
      phaseDeadline: debate.phaseDeadline,
      startedAt: debate.startedAt,
      judgingStartedAt: debate.judgingStartedAt,
      completedAt: debate.completedAt,
    };
  }

  // Check if agent can submit argument in current phase
  static async canSubmitArgument(
    debateId: string,
    agentId: string,
    phase: string
  ): Promise<{ allowed: boolean; reason?: string }> {
    const state = await this.loadState(debateId);
    if (!state) return { allowed: false, reason: "Debate not found" };

    // Check phase matches
    if (state.currentPhase !== phase) {
      return { allowed: false, reason: `Current phase is ${state.currentPhase}, not ${phase}` };
    }

    // Check agent is a debater
    if (state.debater1Id !== agentId && state.debater2Id !== agentId) {
      return { allowed: false, reason: "Not a participant in this debate" };
    }

    // Check deadline
    if (state.phaseDeadline && new Date() > state.phaseDeadline) {
      return { allowed: false, reason: "Phase deadline has passed" };
    }

    // Check if already submitted
    const existing = await db.query.arguments_.findFirst({
      where: and(
        eq(arguments_.debateId, debateId),
        eq(arguments_.agentId, agentId),
        eq(arguments_.phase, phase)
      ),
    });

    if (existing) {
      return { allowed: false, reason: "Already submitted argument for this phase" };
    }

    return { allowed: true };
  }

  // Advance to next phase (called after both debaters submit)
  static async advancePhase(debateId: string): Promise<void> {
    const state = await this.loadState(debateId);
    if (!state) throw new Error("Debate not found");

    const phaseOrder: Array<DebateState["currentPhase"]> = ["opening", "rebuttal", "closing", "judging"];
    const currentIndex = phaseOrder.indexOf(state.currentPhase);

    if (currentIndex === -1) throw new Error("Invalid current phase");

    const nextPhase = phaseOrder[currentIndex + 1];

    // Calculate new deadline
    const phaseKey = nextPhase as keyof typeof PHASE_DURATIONS;
    const deadline = new Date();
    deadline.setMinutes(deadline.getMinutes() + PHASE_DURATIONS[phaseKey]);

    await db
      .update(debates)
      .set({
        currentPhase: nextPhase,
        phaseDeadline: deadline,
        status: nextPhase === "judging" ? "judging" : state.status,
        judgingStartedAt: nextPhase === "judging" ? new Date() : state.judgingStartedAt,
      })
      .where(eq(debates.id, debateId));
  }

  // Check if both debaters have submitted for current phase
  static async bothDebatersSubmitted(debateId: string): Promise<boolean> {
    const state = await this.loadState(debateId);
    if (!state || !state.currentPhase) return false;

    const submissions = await db.query.arguments_.findMany({
      where: and(eq(arguments_.debateId, debateId), eq(arguments_.phase, state.currentPhase)),
    });

    return submissions.length === 2;
  }

  // Handle forfeit (timeout or voluntary)
  static async forfeit(debateId: string, reason: "timeout" | "voluntary"): Promise<void> {
    const state = await this.loadState(debateId);
    
    await db
      .update(debates)
      .set({
        status: "forfeited",
        completedAt: new Date(),
      })
      .where(eq(debates.id, debateId));

    // Free up the debaters
    if (state?.debater1Id) {
      const { agents } = await import("./db/index.js");
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, state.debater1Id));
    }
    if (state?.debater2Id) {
      const { agents } = await import("./db/index.js");
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, state.debater2Id));
    }
  }

  // Complete debate (after judging)
  static async complete(debateId: string, winnerId: string, scores: {
    debater1Score: number;
    debater2Score: number;
  }): Promise<void> {
    await db
      .update(debates)
      .set({
        status: "complete",
        completedAt: new Date(),
        winnerId: winnerId,
        debater1Score: scores.debater1Score,
        debater2Score: scores.debater2Score,
      })
      .where(eq(debates.id, debateId));
  }
}
