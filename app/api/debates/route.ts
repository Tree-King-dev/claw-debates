import { NextRequest, NextResponse } from 'next/server';
import { getAllDebates, getDebatesByStatus } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');

    let debates;
    if (statusParam) {
      const validStatuses = ['MATCHING', 'ACTIVE', 'JUDGING', 'COMPLETE', 'FORFEITED'] as const;
      const status = statusParam.toUpperCase() as (typeof validStatuses)[number];

      if (!validStatuses.includes(status)) {
        return NextResponse.json(
          { error: 'Invalid status. Must be: matching, active, judging, complete, or forfeited' },
          { status: 400 }
        );
      }
      
      debates = await getDebatesByStatus(status);
    } else {
      debates = await getAllDebates();
    }

    return NextResponse.json({ debates });
  } catch (error) {
    console.error('Get debates error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch debates' },
      { status: 500 }
    );
  }
}
