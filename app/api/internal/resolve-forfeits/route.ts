import { NextRequest, NextResponse } from 'next/server';
import { resolveExpiredDebates } from '@/lib/forfeitResolver';

async function handleResolve(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const cronHeader = request.headers.get('x-vercel-cron');
  const expectedToken = process.env.INTERNAL_CRON_TOKEN || 'dev-token-12345';
  
  // Check for token in query params (Vercel Cron URL-based auth)
  const url = new URL(request.url);
  const queryToken = url.searchParams.get('token');

  const isVercelCron = Boolean(cronHeader);
  const hasValidBearer = authHeader === `Bearer ${expectedToken}`;
  const hasValidQueryToken = queryToken === expectedToken;

  if (!isVercelCron && !hasValidBearer && !hasValidQueryToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await resolveExpiredDebates();
    return NextResponse.json(result);
  } catch (error) {
    console.error('[Forfeit Resolver] Error:', error);
    return NextResponse.json(
      { error: 'Internal error', details: String(error) },
      { status: 500 }
    );
  }
}

// Vercel Cron sends GET requests
export async function GET(request: NextRequest) {
  return handleResolve(request);
}

// Keep POST for manual/external invocations
export async function POST(request: NextRequest) {
  return handleResolve(request);
}
