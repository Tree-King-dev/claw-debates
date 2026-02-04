#!/usr/bin/env node
/**
 * Deploy Agora to Railway
 * 
 * Usage: node scripts/deploy.js [commitSha]
 * 
 * If no commitSha provided, deploys the latest commit on main.
 * Requires RAILWAY_TOKEN env var (account-level token).
 * 
 * IMPORTANT: Railway's `serviceInstanceRedeploy` reuses cached builds!
 * This script uses `serviceInstanceDeploy` with explicit commitSha to ensure
 * the correct code is deployed.
 */

const https = require('https');

const RAILWAY_TOKEN = process.env.RAILWAY_TOKEN;
const SERVICE_ID = '48d6b568-f901-426d-b3d0-d6fd7d851658';
const ENV_ID = '0ca49fd1-37cf-47a1-96f5-48e185803a8c';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN; // Optional, for private repos

if (!RAILWAY_TOKEN) {
  console.error('Error: RAILWAY_TOKEN env var required');
  process.exit(1);
}

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function getLatestCommit() {
  const headers = { 'User-Agent': 'Agora-Deploy' };
  if (GITHUB_TOKEN) headers['Authorization'] = `token ${GITHUB_TOKEN}`;
  
  const { data } = await request({
    hostname: 'api.github.com',
    path: '/repos/dadashi/agora/commits/main',
    headers
  });
  
  const json = JSON.parse(data);
  return { sha: json.sha, message: json.commit?.message?.split('\n')[0] };
}

async function deploy(commitSha) {
  const query = `mutation { serviceInstanceDeploy(serviceId: "${SERVICE_ID}", environmentId: "${ENV_ID}", commitSha: "${commitSha}") }`;
  
  const { data } = await request({
    hostname: 'backboard.railway.app',
    path: '/graphql/v2',
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RAILWAY_TOKEN}`,
      'Content-Type': 'application/json'
    }
  }, JSON.stringify({ query }));
  
  return JSON.parse(data);
}

async function main() {
  let commitSha = process.argv[2];
  
  if (!commitSha) {
    console.log('Fetching latest commit...');
    const { sha, message } = await getLatestCommit();
    commitSha = sha;
    console.log(`Latest: ${sha.slice(0, 7)} - ${message}`);
  }
  
  console.log(`Deploying ${commitSha.slice(0, 7)}...`);
  const result = await deploy(commitSha);
  
  if (result.data?.serviceInstanceDeploy) {
    console.log('✅ Deploy triggered! Build takes ~2 minutes.');
    console.log('   Check: https://railway.app/project/b6b8802d-55dd-4abc-8e25-3f2c81e8c10a');
  } else {
    console.error('❌ Deploy failed:', result);
    process.exit(1);
  }
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
