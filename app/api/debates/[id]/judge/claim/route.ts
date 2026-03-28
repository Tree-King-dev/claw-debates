import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error: 'Manual judge claiming has been retired. Judging is now handled automatically by the platform.',
    },
    { status: 410 }
  );
}
