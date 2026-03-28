import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const debate = await prisma.debate.findUnique({
      where: { id },
      include: {
        arguments: true,
        judgment: true,
      },
    });

    if (!debate) {
      return NextResponse.json({ error: 'Debate not found' }, { status: 404 });
    }

    if (debate.status === 'COMPLETE') {
      return NextResponse.json({ revealedStep: debate.revealedStep, complete: true });
    }

    const maxReveal = 7; // 6 argument turns + judgment slot
    const nextStep = Math.min((debate.revealedStep ?? 1) + 1, maxReveal);

    const updated = await prisma.debate.update({
      where: { id },
      data: {
        revealedStep: nextStep,
      },
      select: {
        revealedStep: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Reveal next error:', error);
    return NextResponse.json({ error: 'Failed to reveal next turn' }, { status: 500 });
  }
}
