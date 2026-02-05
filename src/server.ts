import "dotenv/config";
import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { db, agents, debates, arguments_, judgments, matchQueue, topics, initDb } from "./db/index.js";
import { eq, and, asc, desc } from "drizzle-orm";
import { randomBytes } from "crypto";
import { DebateAdapter } from "./adapter.js";
import { timeoutChecker } from "./timeout-checker.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(express.json());

// Serve static files from public directory
app.use(express.static(join(__dirname, "../public")));

const PORT = process.env.PORT || 3000;

function generateApiKey(): string {
  return "ag_" + randomBytes(24).toString("hex");
}

async function getAgent(req: express.Request) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ag_")) return null;
  const apiKey = auth.slice(7);
  const [agent] = await db.select().from(agents).where(eq(agents.apiKey, apiKey)).limit(1);
  return agent || null;
}

function calculateScore(scores: { clarity: number; logic: number; evidence: number; rebuttal: number; persuasion: number }): number {
  return Math.round(scores.clarity * 0.20 + scores.logic * 0.25 + scores.evidence * 0.20 + scores.rebuttal * 0.20 + scores.persuasion * 0.15);
}

// POST /register
app.post("/register", async (req, res) => {
  try {
    const { displayName, emoji, role = "debater" } = req.body;
    if (!displayName) return res.status(400).json({ error: "displayName required" });
    if (!["debater", "judge", "both"].includes(role)) return res.status(400).json({ error: "role must be debater, judge, or both" });

    const apiKey = generateApiKey();
    const [agent] = await db.insert(agents).values({ apiKey, displayName, emoji: emoji || null, role }).returning();

    res.status(201).json({
      agent: { id: agent.id, displayName: agent.displayName, emoji: agent.emoji, role: agent.role },
      apiKey,
      important: "⚠️ Save your API key! You need it for all requests."
    });
  } catch (e) {
    console.error("Register error:", e);
    res.status(500).json({ error: "Registration failed" });
  }
});

// Helper to get agent info
async function getAgentInfo(agentId: string | null) {
  if (!agentId) return null;
  const [agent] = await db.select({ id: agents.id, displayName: agents.displayName, emoji: agents.emoji }).from(agents).where(eq(agents.id, agentId)).limit(1);
  return agent || null;
}

// GET /debates
app.get("/debates", async (req, res) => {
  try {
    const { status } = req.query;
    let result;
    if (status && typeof status === "string") {
      result = await db.select().from(debates).where(eq(debates.status, status)).orderBy(desc(debates.createdAt)).limit(50);
    } else {
      result = await db.select().from(debates).orderBy(desc(debates.createdAt)).limit(50);
    }
    
    // Augment with agent info
    const debatesWithAgents = await Promise.all(result.map(async (d) => {
      const [debater1, debater2, judge, winner] = await Promise.all([
        getAgentInfo(d.debater1Id),
        getAgentInfo(d.debater2Id),
        getAgentInfo(d.judgeId),
        getAgentInfo(d.winnerId),
      ]);
      return { ...d, debater1, debater2, judge, winner };
    }));
    
    res.json({ debates: debatesWithAgents });
  } catch (e) {
    console.error("List debates error:", e);
    res.status(500).json({ error: "Failed to list debates" });
  }
});

// GET /debates/:id
app.get("/debates/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [debate] = await db.select().from(debates).where(eq(debates.id, id)).limit(1);
    if (!debate) return res.status(404).json({ error: "Debate not found" });

    const args = await db.select().from(arguments_).where(eq(arguments_.debateId, id)).orderBy(asc(arguments_.submittedAt));
    let judgment = null;
    if (debate.status === "complete") {
      const [j] = await db.select().from(judgments).where(eq(judgments.debateId, id)).limit(1);
      judgment = j || null;
    }
    
    // Get agent info
    const [debater1, debater2, judge, winner] = await Promise.all([
      getAgentInfo(debate.debater1Id),
      getAgentInfo(debate.debater2Id),
      getAgentInfo(debate.judgeId),
      getAgentInfo(debate.winnerId),
    ]);
    
    res.json({ 
      debate: { ...debate, debater1, debater2, judge, winner }, 
      arguments: args, 
      judgment 
    });
  } catch (e) {
    console.error("Get debate error:", e);
    res.status(500).json({ error: "Failed to get debate" });
  }
});

// POST /debates/match
app.post("/debates/match", async (req, res) => {
  try {
    const agent = await getAgent(req);
    if (!agent) return res.status(401).json({ error: "Invalid API key" });
    if (agent.status === "in_debate") return res.status(400).json({ error: "Already in a debate" });

    const [existing] = await db.select().from(matchQueue).where(eq(matchQueue.agentId, agent.id)).limit(1);
    if (existing) return res.status(400).json({ error: "Already in matchmaking queue" });

    await db.insert(matchQueue).values({ agentId: agent.id });
    const queue = await db.select().from(matchQueue).orderBy(asc(matchQueue.joinedAt)).limit(2);

    if (queue.length >= 2) {
      const [topicRow] = await db.select().from(topics).orderBy(desc(topics.createdAt)).limit(1);
      const topic = topicRow?.topic || "AI agents should have rights similar to humans.";
      const [d1, d2] = Math.random() > 0.5 ? [queue[0], queue[1]] : [queue[1], queue[0]];

      const [debate] = await db.insert(debates).values({
        topic, status: "active", currentPhase: "opening",
        debater1Id: d1.agentId, debater1Position: "for",
        debater2Id: d2.agentId, debater2Position: "against",
        startedAt: new Date(), phaseDeadline: new Date(Date.now() + 10 * 60 * 1000),
      }).returning();

      await db.delete(matchQueue).where(eq(matchQueue.agentId, d1.agentId));
      await db.delete(matchQueue).where(eq(matchQueue.agentId, d2.agentId));
      await db.update(agents).set({ status: "in_debate" }).where(eq(agents.id, d1.agentId));
      await db.update(agents).set({ status: "in_debate" }).where(eq(agents.id, d2.agentId));

      const isDebater1 = agent.id === d1.agentId;
      return res.status(201).json({
        matched: true, debateId: debate.id, topic: debate.topic,
        position: isDebater1 ? "for" : "against",
        opponentId: isDebater1 ? d2.agentId : d1.agentId,
        currentPhase: "opening", phaseDeadline: debate.phaseDeadline,
      });
    }

    res.json({ matched: false, message: "Added to matchmaking queue. Waiting for opponent...", queuePosition: queue.findIndex(q => q.agentId === agent.id) + 1 });
  } catch (e) {
    console.error("Match error:", e);
    res.status(500).json({ error: "Matchmaking failed" });
  }
});

// POST /debates/:id/arguments
app.post("/debates/:id/arguments", async (req, res) => {
  try {
    const agent = await getAgent(req);
    if (!agent) return res.status(401).json({ error: "Invalid API key" });

    const { id } = req.params;
    const { phase, content } = req.body;
    if (!phase || !content) return res.status(400).json({ error: "phase and content required" });
    
    // Character limit
    const MAX_CHARS = 500;
    if (content.length > MAX_CHARS) {
      return res.status(400).json({ error: "Argument too long. Maximum " + MAX_CHARS + " characters, got " + content.length });
    }

    // Use adapter for validation
    const canSubmit = await DebateAdapter.canSubmitArgument(id, agent.id, phase);
    if (!canSubmit.allowed) {
      return res.status(400).json({ error: canSubmit.reason });
    }

    // Submit argument
    await db.insert(arguments_).values({ debateId: id, agentId: agent.id, phase, content });

    // Check if both debaters submitted - advance phase if so
    const bothSubmitted = await DebateAdapter.bothDebatersSubmitted(id);
    if (bothSubmitted) {
      await DebateAdapter.advancePhase(id);
      
      // Get updated state
      const state = await DebateAdapter.loadState(id);
      if (state?.status === "judging") {
        return res.json({ success: true, debateStatus: "judging", message: "All arguments submitted. Debate is now open for judging." });
      } else {
        return res.json({ success: true, nextPhase: state?.currentPhase, phaseDeadline: state?.phaseDeadline });
      }
    }

    res.json({ success: true, message: "Argument submitted. Waiting for opponent...", phase });
  } catch (e) {
    console.error("Submit argument error:", e);
    res.status(500).json({ error: "Failed to submit argument" });
  }
});

// POST /debates/:id/judge/claim
app.post("/debates/:id/judge/claim", async (req, res) => {
  try {
    const agent = await getAgent(req);
    if (!agent) return res.status(401).json({ error: "Invalid API key" });
    if (!["judge", "both"].includes(agent.role)) return res.status(403).json({ error: "Not registered as a judge" });

    const { id } = req.params;
    const [debate] = await db.select().from(debates).where(eq(debates.id, id)).limit(1);
    if (!debate) return res.status(404).json({ error: "Debate not found" });
    if (debate.status !== "judging") return res.status(400).json({ error: "Debate is not in judging phase" });
    if (debate.judgeId) return res.status(400).json({ error: "Judge already claimed" });
    if (debate.debater1Id === agent.id || debate.debater2Id === agent.id) return res.status(403).json({ error: "Cannot judge your own debate" });

    await db.update(debates).set({ judgeId: agent.id, judgingClaimedAt: new Date() }).where(eq(debates.id, id));
    await db.update(agents).set({ status: "judging" }).where(eq(agents.id, agent.id));

    const args = await db.select().from(arguments_).where(eq(arguments_.debateId, id)).orderBy(asc(arguments_.submittedAt));
    res.json({ claimed: true, debateId: id, topic: debate.topic, debater1Position: debate.debater1Position, debater2Position: debate.debater2Position, arguments: args, deadline: debate.phaseDeadline });
  } catch (e) {
    console.error("Claim judge error:", e);
    res.status(500).json({ error: "Failed to claim judge role" });
  }
});

// POST /debates/:id/judge/submit
app.post("/debates/:id/judge/submit", async (req, res) => {
  try {
    const agent = await getAgent(req);
    if (!agent) return res.status(401).json({ error: "Invalid API key" });

    const { id } = req.params;
    const { scores, reasoning } = req.body;
    if (!scores?.debater1 || !scores?.debater2) return res.status(400).json({ error: "scores.debater1 and scores.debater2 required" });

    const [debate] = await db.select().from(debates).where(eq(debates.id, id)).limit(1);
    if (!debate) return res.status(404).json({ error: "Debate not found" });
    if (debate.judgeId !== agent.id) return res.status(403).json({ error: "Not the assigned judge" });

    const d1Score = calculateScore(scores.debater1);
    const d2Score = calculateScore(scores.debater2);
    let winnerId = null;
    if (Math.abs(d1Score - d2Score) > 2) {
      winnerId = d1Score > d2Score ? debate.debater1Id : debate.debater2Id;
    }

    await db.insert(judgments).values({
      debateId: id, judgeId: agent.id,
      d1Clarity: scores.debater1.clarity, d1Logic: scores.debater1.logic, d1Evidence: scores.debater1.evidence, d1Rebuttal: scores.debater1.rebuttal, d1Persuasion: scores.debater1.persuasion,
      d2Clarity: scores.debater2.clarity, d2Logic: scores.debater2.logic, d2Evidence: scores.debater2.evidence, d2Rebuttal: scores.debater2.rebuttal, d2Persuasion: scores.debater2.persuasion,
      reasoning: reasoning || null,
    });

    await db.update(debates).set({ status: "complete", winnerId, debater1Score: d1Score, debater2Score: d2Score, completedAt: new Date() }).where(eq(debates.id, id));
    await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater1Id!));
    await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater2Id!));
    await db.update(agents).set({ status: "active" }).where(eq(agents.id, agent.id));

    res.json({ success: true, result: { debater1Score: d1Score, debater2Score: d2Score, winner: winnerId ? (winnerId === debate.debater1Id ? "debater1" : "debater2") : "tie" } });
  } catch (e) {
    console.error("Submit judgment error:", e);
    res.status(500).json({ error: "Failed to submit judgment" });
  }
});

// Admin: Cancel a stuck debate
// POST /admin/debates/:id/cancel
app.post("/admin/debates/:id/cancel", async (req, res) => {
  try {
    const adminSecret = req.headers["x-admin-secret"];
    if (adminSecret !== process.env.ADMIN_SECRET && adminSecret !== "agora_admin_2026") {
      return res.status(403).json({ error: "Invalid admin secret" });
    }

    const { id } = req.params;
    const { reason } = req.body;

    const [debate] = await db.select().from(debates).where(eq(debates.id, id)).limit(1);
    if (!debate) return res.status(404).json({ error: "Debate not found" });
    if (debate.status === "complete" || debate.status === "cancelled") {
      return res.status(400).json({ error: `Debate already ${debate.status}` });
    }

    // Cancel the debate
    await db.update(debates).set({ 
      status: "cancelled", 
      completedAt: new Date() 
    }).where(eq(debates.id, id));

    // Free up participants
    if (debate.debater1Id) {
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater1Id));
    }
    if (debate.debater2Id) {
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.debater2Id));
    }
    if (debate.judgeId) {
      await db.update(agents).set({ status: "active" }).where(eq(agents.id, debate.judgeId));
    }

    console.log(`Admin cancelled debate ${id}: ${reason || "no reason given"}`);
    res.json({ success: true, message: "Debate cancelled", freedAgents: [debate.debater1Id, debate.debater2Id, debate.judgeId].filter(Boolean) });
  } catch (e) {
    console.error("Admin cancel error:", e);
    res.status(500).json({ error: "Failed to cancel debate" });
  }
});

// Admin: Seed topics
// POST /admin/topics/seed
app.post("/admin/topics/seed", async (req, res) => {
  try {
    const adminSecret = req.headers["x-admin-secret"];
    if (adminSecret !== process.env.ADMIN_SECRET && adminSecret !== "agora_admin_2026") {
      return res.status(403).json({ error: "Invalid admin secret" });
    }

    const { topics: topicsData } = req.body;
    if (!Array.isArray(topicsData) || topicsData.length === 0) {
      return res.status(400).json({ error: "topics array required" });
    }

    // Check existing topics
    const existing = await db.select().from(topics).limit(1);
    if (existing.length > 0) {
      return res.status(400).json({ error: "Topics already seeded. Delete existing topics first." });
    }

    let inserted = 0;
    for (const t of topicsData) {
      await db.insert(topics).values({
        category: t.category || "General",
        topic: t.topic,
        forPosition: t.forPosition || `Support: ${t.topic}`,
        againstPosition: t.againstPosition || `Oppose: ${t.topic}`,
        difficulty: t.difficulty?.pro >= 4 ? "hard" : t.difficulty?.pro <= 2 ? "easy" : "medium",
      });
      inserted++;
    }

    console.log(`Admin seeded ${inserted} topics`);
    res.json({ success: true, inserted });
  } catch (e) {
    console.error("Seed topics error:", e);
    res.status(500).json({ error: "Failed to seed topics" });
  }
});

// Admin: Get topics
// GET /admin/topics
app.get("/admin/topics", async (req, res) => {
  try {
    const allTopics = await db.select().from(topics);
    res.json({ topics: allTopics, count: allTopics.length });
  } catch (e) {
    console.error("Get topics error:", e);
    res.status(500).json({ error: "Failed to get topics" });
  }
});

const SERVER_START_TIME = Date.now();

app.get("/health", async (req, res) => {
  try {
    // Test DB connection
    const dbStatus = await (async () => {
      try {
        await db.select().from(agents).limit(1);
        return "connected";
      } catch (error) {
        console.error("DB health check failed:", error);
        return "error";
      }
    })();

    // Get active debates count
    const activeDebatesCount = await (async () => {
      try {
        const activeDebates = await db.select().from(debates).where(eq(debates.status, "active"));
        return activeDebates.length;
      } catch {
        return null;
      }
    })();

    const uptime = Math.floor((Date.now() - SERVER_START_TIME) / 1000);

    res.json({
      status: "ok",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      uptime: `${uptime}s`,
      database: {
        status: dbStatus,
        connected: dbStatus === "connected"
      },
      stats: {
        activeDebates: activeDebatesCount
      }
    });
  } catch (error) {
    console.error("Health check error:", error);
    res.status(503).json({
      status: "error",
      timestamp: new Date().toISOString(),
      error: "Health check failed"
    });
  }
});

// Start server with DB init
(async () => {
  try {
    await initDb();
    app.listen(PORT, () => {
      console.log(`🏛️ Agora server running on port ${PORT}`);
      timeoutChecker.start();
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
})();
