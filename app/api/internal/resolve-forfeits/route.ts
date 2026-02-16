import { NextRequest, NextResponse } from 'next/server';
import { resolveExpiredDebates } from '@/lib/forfeitResolver';

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const expectedToken = process.env.INTERNAL_CRON_TOKEN || 'dev-token-12345';

  if (!authHeader || authHeader !== `Bearer ${expectedToken}`) {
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
