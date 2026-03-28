import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { judgeDebateNow } from '@/lib/autoJudge';

export const runtime = 'nodejs';

function addSeconds(seconds: number) {
  return new Date(Date.now() + seconds * 1000);
}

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

    const now = new Date();
    const nextDeadline = addSeconds(60);

    if (debate.status === 'JUDGING') {
      return NextResponse.json({
        revealedStep: debate.revealedStep,
        judging: true,
      });
    }

    const currentStep = debate.revealedStep ?? 1;

    if (currentStep < 6) {
      const updated = await prisma.debate.update({
        where: { id },
        data: {
          revealedStep: currentStep + 1,
          revealedStepDeadline: nextDeadline,
        },
        select: {
          revealedStep: true,
          revealedStepDeadline: true,
        },
      });

      return NextResponse.json(updated);
    }

    await prisma.debate.update({
      where: { id },
      data: {
        revealedStep: 7,
        status: 'JUDGING',
        judgeClaimedAt: new Date(),
        revealedStepDeadline: nextDeadline,
      },
    });

    void judgeDebateNow(id).catch((error) => {
      console.error('Judge-now error:', error);
      void prisma.debate.update({
        where: { id },
        data: {
          judgeClaimedAt: null,
        },
      }).catch(() => {});
    });

    return NextResponse.json({
      revealedStep: 7,
      judging: true,
      revealedStepDeadline: nextDeadline,
    });
  } catch (error) {
    console.error('Reveal next error:', error);
    return NextResponse.json({ error: 'Failed to reveal next turn' }, { status: 500 });
  }
}
