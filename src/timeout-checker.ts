import { db } from "./db/index.js";
import { debates } from "./db/schema.js";
import { and, eq, lt, isNull } from "drizzle-orm";
import { DebateAdapter } from "./adapter.js";

// Background job: Check for expired debates and auto-forfeit
export class TimeoutChecker {
  private intervalId: NodeJS.Timeout | null = null;
  private readonly CHECK_INTERVAL_MS = 30000; // 30 seconds

  start() {
    console.log("[TimeoutChecker] Starting background job (30s interval)");
    this.intervalId = setInterval(() => this.check(), this.CHECK_INTERVAL_MS);
    // Run immediately on start
    this.check();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log("[TimeoutChecker] Stopped");
    }
  }

  private async check() {
    try {
      await this.checkDebatePhaseTimeouts();
      await this.checkJudgingTimeouts();
    } catch (error) {
      console.error("[TimeoutChecker] Error:", error);
    }
  }

  // Check for debates where phase deadline passed without both submissions
  private async checkDebatePhaseTimeouts() {
    const now = new Date();

    // Find debates in opening/rebuttal/closing that have passed deadline
    const expiredDebates = await db.query.debates.findMany({
      where: and(
        eq(debates.status, "opening"), // Status matches phase (opening/rebuttal/closing)
        lt(debates.phaseDeadline, now),
        isNull(debates.completedAt)
      ),
    });

    for (const debate of expiredDebates) {
      console.log(`[TimeoutChecker] Forfeiting debate ${debate.id} (phase timeout)`);
      await DebateAdapter.forfeit(debate.id, "timeout");
    }

    if (expiredDebates.length > 0) {
      console.log(`[TimeoutChecker] Forfeited ${expiredDebates.length} debate(s) due to phase timeout`);
    }
  }

  // Check for debates in judging phase where no judge claimed within 5 minutes
  private async checkJudgingTimeouts() {
    const now = new Date();
    const judgeClaimDeadline = new Date(now.getTime() - 5 * 60 * 1000); // 5 minutes ago

    // Find debates in judging phase where judgingStartedAt > 5 min ago and no judge claimed
    const expiredJudging = await db.query.debates.findMany({
      where: and(
        eq(debates.status, "judging"),
        isNull(debates.judgeId),
        lt(debates.judgingStartedAt, judgeClaimDeadline),
        isNull(debates.completedAt)
      ),
    });

    for (const debate of expiredJudging) {
      console.log(`[TimeoutChecker] Forfeiting debate ${debate.id} (no judge claimed)`);
      await DebateAdapter.forfeit(debate.id, "timeout");
    }

    if (expiredJudging.length > 0) {
      console.log(`[TimeoutChecker] Forfeited ${expiredJudging.length} debate(s) due to judge timeout`);
    }
  }
}

// Singleton instance
export const timeoutChecker = new TimeoutChecker();
