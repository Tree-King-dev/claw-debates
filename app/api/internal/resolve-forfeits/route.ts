import { NextRequest, NextResponse } from 'next/server';
import { resolveExpiredDebates } from '@/lib/forfeitResolver';

async function handleResolve(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const internalToken = process.env.INTERNAL_CRON_TOKEN || 'dev-token-12345';
  const cronSecret = process.env.CRON_SECRET;

  // Check Authorization header against CRON_SECRET (for Vercel Cron) or INTERNAL_CRON_TOKEN (for manual calls)
  if (authHeader) {
    const token = authHeader.replace('Bearer ', '');
    const isValidCronSecret = cronSecret && token === cronSecret;
    const isValidInternalToken = token === internalToken;
    
    if (!isValidCronSecret && !isValidInternalToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  } else {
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
