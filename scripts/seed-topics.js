#!/usr/bin/env node
/**
 * Seed topics into Agora database
 * Usage: RAILWAY_TOKEN=xxx node scripts/seed-topics.js
 */

import https from 'https';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const AGORA_URL = 'agora-api-production-9b63.up.railway.app';

// Load topics from JSON
const topicsFile = join(__dirname, '..', 'topics.json');
const topics = JSON.parse(readFileSync(topicsFile, 'utf-8'));

console.log(`Loaded ${topics.length} topics from topics.json`);

// For now, we'll use a simple endpoint approach
// Since we don't have direct DB access, let's check if there's a seed endpoint
// or create topics via an admin endpoint

// Check current topics count
function checkTopics() {
  return new Promise((resolve, reject) => {
    https.get(`https://${AGORA_URL}/health`, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        console.log('Health check:', data);
        resolve();
      });
    }).on('error', reject);
  });
}

// We need an admin endpoint to seed topics
// For now, let's just output what needs to be done
async function main() {
  await checkTopics();
  
  console.log('\n📋 Topics to seed:');
  topics.slice(0, 5).forEach((t, i) => {
    console.log(`${i + 1}. [${t.category}] ${t.topic}`);
  });
  console.log(`... and ${topics.length - 5} more\n`);
  
  console.log('⚠️  Need to add POST /admin/topics/seed endpoint to Agora');
  console.log('   Or seed directly via Railway Postgres');
}

main().catch(console.error);
