import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { judgeDebateNow } from '@/lib/autoJudge';
import { buildRevealDeadline, deriveDebateProgressState } from '@/lib/debateProgress';

export const runtime = 'nodejs';

async function getDebateSnapshot(id: string) {
  return prisma.debate.findUnique({
    where: { id },
    include: {
      arguments: true,
      judgment: true,
    },
  });
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const outcome = await prisma.$transaction(async (tx) => {
      const debate = await tx.debate.findUnique({
        where: { id },
        include: {
          arguments: true,
          judgment: true,
        },
      });

      if (!debate) {
        return { kind: 'not_found' as const };
      }

      const progress = deriveDebateProgressState({
        debate,
        argumentsList: debate.arguments,
        judgment: debate.judgment,
      });

      if (progress.isPresentationComplete) {
        return {
          kind: 'complete' as const,
          debate: {
            revealedStep: 8,
            revealedStepDeadline: null,
          },
        };
      }

      if (progress.canAdvanceReveal && progress.revealableNextStep) {
        const nextRevealStep = progress.revealableNextStep + 1;
        const nextDeadline = buildRevealDeadline();
        const update = await tx.debate.updateMany({
          where: {
            id: debate.id,
            status: debate.status,
            revealedStep: progress.storedRevealStep,
          },
          data: {
            revealedStep: nextRevealStep,
            revealedStepDeadline: nextDeadline,
          },
        });

        if (update.count > 0) {
          return {
            kind: 'revealed' as const,
            debate: {
              revealedStep: nextRevealStep,
              revealedStepDeadline: nextDeadline,
            },
          };
        }

        return { kind: 'raced' as const };
      }

      if (progress.canTriggerJudging) {
        const nextDeadline = buildRevealDeadline();
        const claimedAt = new Date();
        const update = await tx.debate.updateMany({
          where: {
            id: debate.id,
            status: 'ACTIVE',
            revealedStep: progress.storedRevealStep,
            OR: [
              { judgeClaimedAt: null },
              { judgeClaimedAt: { lt: new Date(Date.now() - 10 * 60 * 1000) } },
            ],
          },
          data: {
            revealedStep: 7,
            status: 'JUDGING',
            judgeClaimedAt: claimedAt,
            revealedStepDeadline: nextDeadline,
          },
        });

        if (update.count > 0) {
          return {
            kind: 'judging_triggered' as const,
            debate: {
              revealedStep: 7,
              revealedStepDeadline: nextDeadline,
              judgeClaimedAt: claimedAt,
            },
          };
        }

        return { kind: 'raced' as const };
      }

      return {
        kind: 'noop' as const,
        debate: {
          revealedStep: progress.canonicalRevealStep,
          revealedStepDeadline: debate.revealedStepDeadline,
          judging: progress.isJudgingInProgress,
          waitingOnGeneration: progress.waitingOnGeneration,
          repairAction: progress.repairAction,
        },
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Debate not found' }, { status: 404 });
    }

    if (outcome.kind === 'judging_triggered') {
      void judgeDebateNow(id).catch((error) => {
        console.error('Judge-now error:', error);
        void prisma.debate.updateMany({
          where: {
            id,
            status: 'JUDGING',
            judgment: { is: null },
          },
          data: {
            judgeClaimedAt: null,
          },
        }).catch(() => {});
      });

      return NextResponse.json({
        revealedStep: 7,
        judging: true,
        revealedStepDeadline: outcome.debate.revealedStepDeadline,
      });
    }

    if (outcome.kind === 'complete') {
      return NextResponse.json({ revealedStep: 8, complete: true });
    }

    if (outcome.kind === 'revealed') {
      return NextResponse.json(outcome.debate);
    }

    const latest = await getDebateSnapshot(id);
    if (!latest) {
      return NextResponse.json({ error: 'Debate not found' }, { status: 404 });
    }

    const progress = deriveDebateProgressState({
      debate: latest,
      argumentsList: latest.arguments,
      judgment: latest.judgment,
    });

    return NextResponse.json({
      revealedStep: progress.canonicalRevealStep,
      revealedStepDeadline: latest.revealedStepDeadline,
      judging: progress.isJudgingInProgress,
      complete: progress.isPresentationComplete,
      waitingOnGeneration: progress.waitingOnGeneration,
      repairAction: progress.repairAction,
    });
  } catch (error) {
    console.error('Reveal next error:', error);
    return NextResponse.json({ error: 'Failed to reveal next turn' }, { status: 500 });
  }
}
