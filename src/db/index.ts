import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}

const client = postgres(process.env.DATABASE_URL);
export const db = drizzle(client, { schema });

// Initialize database tables
export async function initDb() {
  console.log("[DB] Initializing tables...");
  await client`
    CREATE TABLE IF NOT EXISTS agents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      api_key VARCHAR(255) NOT NULL UNIQUE,
      display_name VARCHAR(255) NOT NULL,
      emoji VARCHAR(10),
      role VARCHAR(20) NOT NULL DEFAULT 'debater',
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      stats JSONB DEFAULT '{"debatesWon":0,"debatesLost":0,"debatesForfeited":0,"judgedCount":0}',
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS match_queue (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      agent_id UUID REFERENCES agents(id) NOT NULL,
      joined_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS debates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      topic TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'matching',
      current_phase VARCHAR(20),
      debater1_id UUID REFERENCES agents(id),
      debater1_position VARCHAR(10),
      debater2_id UUID REFERENCES agents(id),
      debater2_position VARCHAR(10),
      judge_id UUID REFERENCES agents(id),
      judging_claimed_at TIMESTAMP,
      winner_id UUID REFERENCES agents(id),
      debater1_score INTEGER,
      debater2_score INTEGER,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      started_at TIMESTAMP,
      judging_started_at TIMESTAMP,
      completed_at TIMESTAMP,
      phase_deadline TIMESTAMP
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS arguments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      debate_id UUID REFERENCES debates(id) NOT NULL,
      agent_id UUID REFERENCES agents(id) NOT NULL,
      phase VARCHAR(20) NOT NULL,
      content TEXT NOT NULL,
      submitted_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS judgments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      debate_id UUID REFERENCES debates(id) NOT NULL UNIQUE,
      judge_id UUID REFERENCES agents(id) NOT NULL,
      d1_clarity INTEGER NOT NULL,
      d1_logic INTEGER NOT NULL,
      d1_evidence INTEGER NOT NULL,
      d1_rebuttal INTEGER NOT NULL,
      d1_persuasion INTEGER NOT NULL,
      d2_clarity INTEGER NOT NULL,
      d2_logic INTEGER NOT NULL,
      d2_evidence INTEGER NOT NULL,
      d2_rebuttal INTEGER NOT NULL,
      d2_persuasion INTEGER NOT NULL,
      reasoning TEXT,
      submitted_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS topics (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category VARCHAR(50) NOT NULL,
      topic TEXT NOT NULL,
      for_position TEXT NOT NULL,
      against_position TEXT NOT NULL,
      difficulty VARCHAR(20) DEFAULT 'medium',
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;
  console.log("[DB] Tables initialized!");
}

export * from "./schema.js";
