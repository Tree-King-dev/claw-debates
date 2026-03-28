import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { deriveDebateProgressState } from '@/lib/debateProgress';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const debate = await prisma.debate.findUnique({
      where: { id },
      include: {
        arguments: true,
        judgment: true,
        debater1: true,
        debater2: true,
      },
    });

    if (!debate) {
      return NextResponse.json(
        { error: 'Debate not found' },
        { status: 404 }
      );
    }

    const progress = deriveDebateProgressState({
      debate,
      argumentsList: debate.arguments,
      judgment: debate.judgment,
    });

    return NextResponse.json({
      debate,
      arguments: debate.arguments,
      revealedStep: progress.canonicalRevealStep,
      progress,
    });
  } catch (error) {
    console.error('Get debate error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch debate' },
      { status: 500 }
    );
  }
}
