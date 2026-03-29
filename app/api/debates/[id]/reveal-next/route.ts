import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildRevealDeadline, deriveDebateProgressState, JUDGE_CLAIM_STALE_MS } from '@/lib/debateProgress';
import { judgeDebateNow } from '@/lib/autoJudge';
import { debateLog } from '@/lib/debateLogger';
import { canReleaseJudgeClaim } from '@/lib/judgeClaim';

export const runtime = 'nodejs';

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

      debateLog.revealRequested(id, debate.revealedStep ?? 1);

      const progress = deriveDebateProgressState({
        debate,
        argumentsList: debate.arguments,
        judgment: debate.judgment,
      });

      if (progress.isPresentationComplete) {
        debateLog.revealNoop(id, 'presentation_complete');
        return {
          kind: 'noop' as const,
          debate: {
            revealedStep: progress.canonicalRevealStep,
            revealedStepDeadline: debate.revealedStepDeadline,
            judging: progress.isJudgingInProgress,
            complete: progress.isPresentationComplete,
            waitingOnGeneration: progress.waitingOnGeneration,
            repairAction: progress.repairAction,
          },
        };
      }

      if (progress.canTriggerJudging) {
        const nextDeadline = buildRevealDeadline();
        const claimedAt = new Date();
        const staleBefore = new Date(Date.now() - JUDGE_CLAIM_STALE_MS);

        const update = await tx.debate.updateMany({
          where: {
            id: debate.id,
            status: 'ACTIVE',
            revealedStep: debate.revealedStep ?? 1,
            OR: [{ judgeClaimedAt: null }, { judgeClaimedAt: { lt: staleBefore } }],
          },
          data: {
            revealedStep: 7,
            status: 'JUDGING',
            judgeClaimedAt: claimedAt,
            revealedStepDeadline: nextDeadline,
          },
        });

        if (update.count > 0) {
          debateLog.judgingTriggered(id, 'reveal-next');
          return {
            kind: 'judging_triggered' as const,
            debate: {
              revealedStep: 7,
              revealedStepDeadline: nextDeadline,
              judgeClaimedAt: claimedAt,
              judging: true,
              complete: false,
              waitingOnGeneration: false,
              repairAction: 'NONE',
            },
          };
        }

        debateLog.revealRaced(id);
        return { kind: 'raced' as const };
      }

      if (progress.canAdvanceReveal && progress.revealableNextStep) {
        const nextDeadline = buildRevealDeadline();
        const nextStep = progress.revealableNextStep + 1;
        const fromStep = progress.storedRevealStep;
        const update = await tx.debate.updateMany({
          where: {
            id: debate.id,
            revealedStep: debate.revealedStep ?? 1,
          },
          data: {
            revealedStep: nextStep,
            revealedStepDeadline: nextDeadline,
          },
        });

        if (update.count > 0) {
          debateLog.revealAdvanced(id, fromStep, nextStep);
          return {
            kind: 'advanced' as const,
            debate: {
              revealedStep: nextStep,
              revealedStepDeadline: nextDeadline,
              judging: false,
              complete: false,
              waitingOnGeneration: false,
              repairAction: 'NONE',
            },
          };
        }

        debateLog.revealRaced(id);
        return { kind: 'raced' as const };
      }

      debateLog.revealNoop(id, progress.waitingOnGeneration ? 'waiting_on_generation' : 'no_action');
      return {
        kind: 'noop' as const,
        debate: {
          revealedStep: progress.canonicalRevealStep,
          revealedStepDeadline: debate.revealedStepDeadline,
          judging: progress.isJudgingInProgress,
          complete: progress.isPresentationComplete,
          waitingOnGeneration: progress.waitingOnGeneration,
          repairAction: progress.repairAction,
        },
      };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Debate not found' }, { status: 404 });
    }

    if (outcome.kind === 'judging_triggered') {
      const ownedClaimedAt = outcome.debate.judgeClaimedAt;
      void judgeDebateNow(id).catch(async (error) => {
        debateLog.judgingFailed(id, String(error?.message || error));

        try {
          const current = await prisma.debate.findUnique({
            where: { id },
            select: {
              status: true,
              judgeClaimedAt: true,
              judgment: { select: { id: true } },
            },
          });

          if (
            !current ||
            !canReleaseJudgeClaim({
              currentStatus: current.status,
              currentClaimedAt: current.judgeClaimedAt,
              hasJudgment: Boolean(current.judgment),
              ownedClaimedAt,
            })
          ) {
            return;
          }

          await prisma.debate.updateMany({
            where: {
              id,
              status: 'JUDGING',
              judgeClaimedAt: ownedClaimedAt,
            },
            data: {
              judgeClaimedAt: null,
              revealedStepDeadline: null,
            },
          });
        } catch {
          // best-effort cleanup only
        }
      });
    }

    if (outcome.kind === 'raced') {
      const latest = await prisma.debate.findUnique({
        where: { id },
        include: {
          arguments: true,
          judgment: true,
        },
      });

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
    }

    return NextResponse.json(outcome.debate);
  } catch (error) {
    console.error('Reveal next error:', error);
    return NextResponse.json({ error: 'Failed to reveal next turn' }, { status: 500 });
  }
}
