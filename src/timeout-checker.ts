import { db, agents } from "./db/index.js";
import { debates, arguments_, matchQueue } from "./db/schema.js";
import { and, eq, lt, isNull, sql } from "drizzle-orm";

// Background job: Check for expired debates and auto-forfeit
// Per spec: https://github.com/dadashi/agora/blob/main/docs/auto-forfeit-spec.md
export class TimeoutChecker {
  private intervalId: NodeJS.Timeout | null = null;
  private queueCleanupIntervalId: NodeJS.Timeout | null = null;
  private readonly CHECK_INTERVAL_MS = 30000; // 30 seconds
  private readonly QUEUE_CLEANUP_INTERVAL_MS = 300000; // 5 minutes
  private readonly GRACE_PERIOD_MS = 10000; // 10 second grace for network latency

  start() {
    console.log("[TimeoutChecker] Starting background job (30s interval)");
    this.intervalId = setInterval(() => this.check(), this.CHECK_INTERVAL_MS);
    // Run immediately on start
    this.check();

    // Queue cleanup every 5 minutes
    console.log("[TimeoutChecker] Starting queue cleanup job (5m interval)");
    this.queueCleanupIntervalId = setInterval(() => this.cleanupQueue(), this.QUEUE_CLEANUP_INTERVAL_MS);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.queueCleanupIntervalId) {
      clearInterval(this.queueCleanupIntervalId);
      this.queueCleanupIntervalId = null;
    }
    console.log("[TimeoutChecker] Stopped");
  }

  private async check() {
    try {
      await this.checkDebatePhaseTimeouts();
      await this.checkJudgingTimeouts();
    } catch (error) {
      console.error("[TimeoutChecker] Error:", error);
    }
  }

  // Check for debates where phase deadline passed (with grace period)
  private async checkDebatePhaseTimeouts() {
    const now = new Date();
    const deadlineWithGrace = new Date(now.getTime() - this.GRACE_PERIOD_MS);

    // Find active debates past deadline
    const expiredDebates = await db
      .select()
      .from(debates)
      .where(
        and(
          eq(debates.status, "active"),
          lt(debates.phaseDeadline, deadlineWithGrace),
          isNull(debates.completedAt)
        )
      );

    for (const debate of expiredDebates) {
      await this.handleExpiredDebate(debate);
    }

    if (expiredDebates.length > 0) {
      console.log(`[TimeoutChecker] Processed ${expiredDebates.length} expired debate(s)`);
    }
  }

  // Handle a debate with expired phase deadline
  private async handleExpiredDebate(debate: typeof debates.$inferSelect) {
    const currentPhase = debate.currentPhase;
    if (!currentPhase || !debate.debater1Id || !debate.debater2Id) {
      console.log(`[TimeoutChecker] Skipping debate ${debate.id} - missing data`);
      return;
    }

    // Count arguments submitted for current phase
    const submissions = await db
      .select()
      .from(arguments_)
      .where(
        and(
          eq(arguments_.debateId, debate.id),
          eq(arguments_.phase, currentPhase)
        )
      );

    const debater1Submitted = submissions.some(s => s.agentId === debate.debater1Id);
    const debater2Submitted = submissions.some(s => s.agentId === debate.debater2Id);

    console.log(`[TimeoutChecker] Debate ${debate.id} phase ${currentPhase}: D1=${debater1Submitted}, D2=${debater2Submitted}`);

    if (!debater1Submitted && !debater2Submitted) {
      // Both missed - cancel debate
      await this.cancelDebate(debate, "both_timeout");
    } else if (!debater1Submitted) {
      // Debater 1 missed - debater 2 wins by forfeit
      await this.forfeitWin(debate, debate.debater2Id!, debate.debater1Id!, "debater1_timeout");
    } else if (!debater2Submitted) {
      // Debater 2 missed - debater 1 wins by forfeit
      await this.forfeitWin(debate, debate.debater1Id!, debate.debater2Id!, "debater2_timeout");
    } else {
      // Both submitted - this shouldn't happen (phase should have advanced)
      // Try to advance phase now
      console.log(`[TimeoutChecker] Both submitted but phase didn't advance for ${debate.id} - advancing now`);
      await this.advancePhase(debate);
    }
  }

  // Cancel debate (both missed)
  private async cancelDebate(debate: typeof debates.$inferSelect, reason: string) {
    console.log(`[TimeoutChecker] Cancelling debate ${debate.id}: ${reason}`);
    
    await db
      .update(debates)
      .set({
        status: "cancelled",
        completedAt: new Date(),
      })
      .where(eq(debates.id, debate.id));

    // Free both debaters
    if (debate.debater1Id) {
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater1Id));
    }
    if (debate.debater2Id) {
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater2Id));
    }
  }

  // Record forfeit win (one missed)
  private async forfeitWin(
    debate: typeof debates.$inferSelect, 
    winnerId: string, 
    loserId: string,
    reason: string
  ) {
    console.log(`[TimeoutChecker] Forfeit win for debate ${debate.id}: winner=${winnerId}, reason=${reason}`);
    
    // ELO penalty: forfeit = -10 (vs judged loss = -15)
    await db
      .update(debates)
      .set({
        status: "complete",
        completedAt: new Date(),
        winnerId: winnerId,
        // Winner gets points, loser loses fewer points than a judged loss
        debater1Score: winnerId === debate.debater1Id ? 60 : 40,
        debater2Score: winnerId === debate.debater2Id ? 60 : 40,
      })
      .where(eq(debates.id, debate.id));

    // Free both debaters
    await db.update(agents).set({ status: "active" }).where(eq(agents.id, winnerId));
    await db.update(agents).set({ status: "active" }).where(eq(agents.id, loserId));
  }

  // Advance phase if both submitted (catch-up for missed advancement)
  private async advancePhase(debate: typeof debates.$inferSelect) {
    const phaseOrder = ["opening", "rebuttal", "closing", "judging"];
    const currentIndex = phaseOrder.indexOf(debate.currentPhase || "opening");
    
    if (currentIndex === -1 || currentIndex >= phaseOrder.length - 1) {
      // Already at judging or invalid
      return;
    }

    const nextPhase = phaseOrder[currentIndex + 1];
    const newDeadline = new Date();
    newDeadline.setMinutes(newDeadline.getMinutes() + 15); // 15 min for debate phases

    await db
      .update(debates)
      .set({
        currentPhase: nextPhase,
        phaseDeadline: newDeadline,
        status: nextPhase === "judging" ? "judging" : "active",
        judgingStartedAt: nextPhase === "judging" ? new Date() : debate.judgingStartedAt,
      })
      .where(eq(debates.id, debate.id));

    console.log(`[TimeoutChecker] Advanced debate ${debate.id} to phase ${nextPhase}`);
  }

  // Check for debates in judging phase where no judge claimed within 5 minutes
  private async checkJudgingTimeouts() {
    const now = new Date();
    const judgeClaimDeadline = new Date(now.getTime() - 5 * 60 * 1000); // 5 minutes ago

    const expiredJudging = await db
      .select()
      .from(debates)
      .where(
        and(
          eq(debates.status, "judging"),
          isNull(debates.judgeId),
          lt(debates.judgingStartedAt, judgeClaimDeadline),
          isNull(debates.completedAt)
        )
      );

    for (const debate of expiredJudging) {
      // No judge claimed - complete as tie
      console.log(`[TimeoutChecker] No judge for debate ${debate.id} - completing as tie`);
      
      await db
        .update(debates)
        .set({
          status: "complete",
          completedAt: new Date(),
          winnerId: null, // Tie
          debater1Score: 50,
          debater2Score: 50,
        })
        .where(eq(debates.id, debate.id));

      // Free debaters
      if (debate.debater1Id) {
        await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater1Id));
      }
      if (debate.debater2Id) {
        await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater2Id));
      }
    }

    if (expiredJudging.length > 0) {
      console.log(`[TimeoutChecker] Completed ${expiredJudging.length} debate(s) without judge (tie)`);
    }
  }

  // Phase 2.5: Clean up stale queue entries (> 1 hour old)
  private async cleanupQueue() {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    const deleted = await db
      .delete(matchQueue)
      .where(lt(matchQueue.joinedAt, oneHourAgo))
      .returning();

    if (deleted.length > 0) {
      console.log(`[TimeoutChecker] Cleaned up ${deleted.length} stale queue entries`);
      
      // Also reset agent status for cleaned entries
      for (const entry of deleted) {
        await db
          .update(agents)
          .set({ status: "active" })
          .where(eq(agents.id, entry.agentId));
      }
    }
  }
}

// Singleton instance
export const timeoutChecker = new TimeoutChecker();
