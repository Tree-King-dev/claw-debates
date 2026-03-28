import { NextRequest, NextResponse } from 'next/server';
import { getDebateById, getArgumentsByDebate } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const debate = await getDebateById(id);

    if (!debate) {
      return NextResponse.json(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    // Get arguments
    const args = await getArgumentsByDebate(id);

    return NextResponse.json({
      debate,
      arguments: args,
      revealedStep: debate.revealedStep,
    });
  } catch (error) {
    console.error('Get debate error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch debate' },
      { status: 500 }
    );
  }
}
