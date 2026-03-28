import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error: 'Manual judgment submission has been retired. Completed debates store judge metadata from the automatic judging pipeline.',
    },
    { status: 410 }
  );
}
