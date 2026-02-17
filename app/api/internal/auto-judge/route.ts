import { NextRequest, NextResponse } from 'next/server';
import { resolveJudgingDebates } from '@/lib/autoJudge';

function isAuthorized(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return false;

  const token = authHeader.replace('Bearer ', '');
  const cronSecret = process.env.CRON_SECRET;
  const internalToken = process.env.INTERNAL_CRON_TOKEN || 'dev-token-12345';

  return (cronSecret && token === cronSecret) || token === internalToken;
}

async function handleAutoJudge(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await resolveJudgingDebates();
    return NextResponse.json(result);
  } catch (error) {
    console.error('[AutoJudge] resolver error', error);
    return NextResponse.json(
      { error: 'Internal error', details: String(error) },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleAutoJudge(request);
}

export async function POST(request: NextRequest) {
  return handleAutoJudge(request);
}
