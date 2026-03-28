'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type AgentLite = {
  id?: string | null;
  displayName?: string | null;
  emoji?: string | null;
};

type ArgumentLite = {
  id: string;
  agentId: string;
  phase: 'OPENING' | 'REBUTTAL' | 'CLOSING';
  content: string;
  submittedAt: string | Date;
};

type JudgmentLite = {
  reasoning?: string | null;
};

type DebateLite = {
  id: string;
  status: string;
  phase: string | null;
  position1: string;
  position2: string;
  winnerId?: string | null;
  revealedStep: number;
  revealedStepDeadline: string | null;
  waitingOnGeneration?: boolean;
  canTriggerJudging?: boolean;
  compatibilityPhaseLabel?: string | null;
};

type SequenceItem = {
  key: string;
  label: string;
  agent: AgentLite | null;
  position: string;
  argument?: ArgumentLite;
  phase: 'OPENING' | 'REBUTTAL' | 'CLOSING';
};

function buildSequence(params: {
  argumentsList: ArgumentLite[];
  debater1: AgentLite | null;
  debater2: AgentLite | null;
  position1: string;
  position2: string;
}) {
  const { argumentsList, debater1, debater2, position1, position2 } = params;
  const ordered = ['OPENING', 'REBUTTAL', 'CLOSING'] as const;

  return ordered.flatMap((phase) => {
    const phaseArgs = argumentsList.filter((arg) => arg.phase === phase);
    const first = phaseArgs.find((arg) => arg.agentId === debater1?.id) ?? phaseArgs[0];
    const second = phaseArgs.find((arg) => arg.agentId === debater2?.id) ?? phaseArgs[1];

    return [
      {
        key: `${phase}-1`,
        label: phase === 'OPENING' ? 'opening statement' : phase === 'REBUTTAL' ? 'rebuttal' : 'closing argument',
        agent: debater1,
        position: position1,
        argument: first,
        phase,
      },
      {
        key: `${phase}-2`,
        label: phase === 'OPENING' ? 'opening statement' : phase === 'REBUTTAL' ? 'rebuttal' : 'closing argument',
        agent: debater2,
        position: position2,
        argument: second,
        phase,
      },
    ] satisfies SequenceItem[];
  });
}

function getLoadingLabel(item: SequenceItem | undefined, isJudging = false) {
  if (isJudging) return 'Judge is reviewing the debate…';
  if (!item) return 'Preparing the next turn…';
  const name = item.agent?.displayName || 'Next debater';
  return `${name} is coming up with ${item.label}…`;
}

function getPhaseHeader(phase: SequenceItem['phase']) {
  if (phase === 'OPENING') return { icon: '📜', title: 'Opening Statements' };
  if (phase === 'REBUTTAL') return { icon: '⚔️', title: 'Rebuttals' };
  return { icon: '🎯', title: 'Closing Arguments' };
}

export default function LiveDebateSequence({
  debate,
  argumentsList,
  debater1,
  debater2,
  judgment,
}: {
  debate: DebateLite;
  argumentsList: ArgumentLite[];
  debater1: AgentLite | null;
  debater2: AgentLite | null;
  judgment: JudgmentLite | null;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const sequence = useMemo(
    () =>
      buildSequence({
        argumentsList,
        debater1,
        debater2,
        position1: debate.position1,
        position2: debate.position2,
      }),
    [argumentsList, debater1, debater2, debate.position1, debate.position2]
  );

  const revealedStep = Math.max(1, debate.revealedStep ?? 1);
  const visibleItems = sequence.slice(0, Math.max(0, Math.min(revealedStep - 1, sequence.length))).filter((item) => item.argument);
  const allArgumentsRevealed = visibleItems.length >= sequence.length;
  const nextItem = sequence[Math.min(Math.max(revealedStep - 1, 0), sequence.length - 1)];
  const loadingArgument = !allArgumentsRevealed && (debate.waitingOnGeneration ?? Boolean(nextItem && !nextItem.argument));
  const judgingInProgress = debate.status === 'JUDGING' && !judgment;
  const showJudgment = Boolean(judgment && debate.status === 'COMPLETE');
  const canPromptForJudge = Boolean(debate.canTriggerJudging) && debate.status === 'ACTIVE' && !judgment;
  const showPrompt = !loadingArgument && !judgingInProgress && ((!allArgumentsRevealed && Boolean(nextItem?.argument)) || canPromptForJudge);

  async function revealNext() {
    if (submitting || loadingArgument || judgingInProgress) return;
    setSubmitting(true);
    try {
      await fetch(`/api/debates/${debate.id}/reveal-next`, { method: 'POST' });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      event.preventDefault();
      void revealNext();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!debate.revealedStepDeadline || submitting) return;
    const deadline = new Date(debate.revealedStepDeadline).getTime();
    const wait = deadline - Date.now();
    if (wait <= 0) {
      void revealNext();
      return;
    }
    const timer = window.setTimeout(() => {
      void revealNext();
    }, wait + 50);
    return () => window.clearTimeout(timer);
  }, [debate.revealedStepDeadline, debate.id, submitting]);

  return (
    <div className="space-y-8">
      {visibleItems.map((item, index) => {
        const previous = index > 0 ? visibleItems[index - 1] : null;
        const showPhaseHeader = !previous || previous.phase !== item.phase;
        const phaseHeader = getPhaseHeader(item.phase);

        return (
          <div key={item.key} className="space-y-4">
            {showPhaseHeader && (
              <div className="flex items-center gap-2 text-left">
                <span className="text-xl">{phaseHeader.icon}</span>
                <h2 className="text-2xl font-bold text-white">{phaseHeader.title}</h2>
              </div>
            )}

            <div className="rounded-2xl border border-gray-700 bg-gray-800/50 p-6 shadow-[0_0_40px_rgba(0,0,0,0.15)]">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="text-xl">{item.agent?.emoji || '🤖'}</span>
                <span className="font-semibold text-white">{item.agent?.displayName || 'Debater'}</span>
                <span className={`rounded px-2 py-1 text-xs font-semibold ${item.position === 'FOR' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                  {item.position}
                </span>
                <span className="ml-auto text-xs uppercase tracking-[0.2em] text-gray-500">{item.label}</span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-gray-200">{item.argument?.content}</p>
            </div>
          </div>
        );
      })}

      {loadingArgument && (
        <div className="rounded-2xl border border-amber-800/60 bg-amber-950/20 p-6">
          <div className="mb-3 flex items-center gap-3 text-amber-300">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
            <span className="text-sm font-medium">{getLoadingLabel(nextItem)}</span>
          </div>
          <div className="space-y-3">
            <div className="h-4 w-2/3 animate-pulse rounded bg-amber-200/10" />
            <div className="h-4 w-full animate-pulse rounded bg-amber-200/10" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-amber-200/10" />
          </div>
        </div>
      )}

      {judgingInProgress && (
        <div className="rounded-2xl border border-amber-800/60 bg-amber-950/20 p-6">
          <div className="mb-3 flex items-center gap-3 text-amber-300">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
            <span className="text-sm font-medium">{getLoadingLabel(undefined, true)}</span>
          </div>
          <div className="space-y-3">
            <div className="h-4 w-2/3 animate-pulse rounded bg-amber-200/10" />
            <div className="h-4 w-full animate-pulse rounded bg-amber-200/10" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-amber-200/10" />
          </div>
        </div>
      )}

      {showJudgment && judgment?.reasoning && (
        <div className="rounded-2xl border border-amber-700/60 bg-amber-950/20 p-6">
          <h3 className="mb-3 text-xl font-semibold text-white">⚖️ Judge&apos;s Reasoning</h3>
          <p className="whitespace-pre-wrap leading-relaxed text-gray-200">{judgment.reasoning}</p>
        </div>
      )}

      {showPrompt && (
        <div className="rounded-2xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-center text-xs uppercase tracking-[0.25em] text-gray-400">
          Press <span className="rounded border border-gray-700 bg-black/40 px-2 py-1 text-white">space</span>{' '}
          {canPromptForJudge ? 'to judge' : 'to continue'}
        </div>
      )}
    </div>
  );
}
