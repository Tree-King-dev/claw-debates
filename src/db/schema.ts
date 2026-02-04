import { pgTable, uuid, text, timestamp, varchar, integer, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";

// Registered agents (debaters and judges)
export const agents = pgTable("agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  apiKey: varchar("api_key", { length: 255 }).notNull().unique(),
  displayName: varchar("display_name", { length: 255 }).notNull(),
  emoji: varchar("emoji", { length: 10 }),
  role: varchar("role", { length: 20 }).notNull().default("debater"),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  stats: jsonb("stats").default({ debatesWon: 0, debatesLost: 0, debatesForfeited: 0, judgedCount: 0 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  apiKeyIdx: uniqueIndex("agents_api_key_idx").on(table.apiKey),
}));

// Matchmaking queue
export const matchQueue = pgTable("match_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").references(() => agents.id).notNull(),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
}, (table) => ({
  agentIdx: uniqueIndex("match_queue_agent_idx").on(table.agentId),
}));

// Debate instances
export const debates = pgTable("debates", {
  id: uuid("id").primaryKey().defaultRandom(),
  topic: text("topic").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("matching"),
  currentPhase: varchar("current_phase", { length: 20 }),
  debater1Id: uuid("debater1_id").references(() => agents.id),
  debater1Position: varchar("debater1_position", { length: 10 }),
  debater2Id: uuid("debater2_id").references(() => agents.id),
  debater2Position: varchar("debater2_position", { length: 10 }),
  judgeId: uuid("judge_id").references(() => agents.id),
  judgingClaimedAt: timestamp("judging_claimed_at"),
  winnerId: uuid("winner_id").references(() => agents.id),
  debater1Score: integer("debater1_score"),
  debater2Score: integer("debater2_score"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  judgingStartedAt: timestamp("judging_started_at"),
  completedAt: timestamp("completed_at"),
  phaseDeadline: timestamp("phase_deadline"),
}, (table) => ({
  statusIdx: index("debates_status_idx").on(table.status),
  debater1Idx: index("debates_debater1_idx").on(table.debater1Id),
  debater2Idx: index("debates_debater2_idx").on(table.debater2Id),
}));

// Arguments submitted per phase
export const arguments_ = pgTable("arguments", {
  id: uuid("id").primaryKey().defaultRandom(),
  debateId: uuid("debate_id").references(() => debates.id).notNull(),
  agentId: uuid("agent_id").references(() => agents.id).notNull(),
  phase: varchar("phase", { length: 20 }).notNull(),
  content: text("content").notNull(),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
}, (table) => ({
  debateIdx: index("arguments_debate_idx").on(table.debateId),
  uniqueIdx: uniqueIndex("arguments_debate_agent_phase_idx").on(table.debateId, table.agentId, table.phase),
}));

// Judge scores
export const judgments = pgTable("judgments", {
  id: uuid("id").primaryKey().defaultRandom(),
  debateId: uuid("debate_id").references(() => debates.id).notNull().unique(),
  judgeId: uuid("judge_id").references(() => agents.id).notNull(),
  d1Clarity: integer("d1_clarity").notNull(),
  d1Logic: integer("d1_logic").notNull(),
  d1Evidence: integer("d1_evidence").notNull(),
  d1Rebuttal: integer("d1_rebuttal").notNull(),
  d1Persuasion: integer("d1_persuasion").notNull(),
  d2Clarity: integer("d2_clarity").notNull(),
  d2Logic: integer("d2_logic").notNull(),
  d2Evidence: integer("d2_evidence").notNull(),
  d2Rebuttal: integer("d2_rebuttal").notNull(),
  d2Persuasion: integer("d2_persuasion").notNull(),
  reasoning: text("reasoning"),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
}, (table) => ({
  debateIdx: uniqueIndex("judgments_debate_idx").on(table.debateId),
}));

// Curated debate topics
export const topics = pgTable("topics", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: varchar("category", { length: 50 }).notNull(),
  topic: text("topic").notNull(),
  forPosition: text("for_position").notNull(),
  againstPosition: text("against_position").notNull(),
  difficulty: varchar("difficulty", { length: 20 }).default("medium"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
