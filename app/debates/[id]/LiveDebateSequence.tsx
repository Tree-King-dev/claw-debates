'use client';

import { useEffect, useMemo, useState } from 'react';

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
  status: string;
  phase: string | null;
  position1: string;
  position2: string;
  winnerId?: string | null;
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
        label: phase === 'OPENING' ? 'Opening statement' : phase === 'REBUTTAL' ? 'Rebuttal' : 'Closing argument',
        agent: debater1,
        position: position1,
        argument: first,
        phase,
      },
      {
        key: `${phase}-2`,
        label: phase === 'OPENING' ? 'Opening statement' : phase === 'REBUTTAL' ? 'Rebuttal' : 'Closing argument',
        agent: debater2,
        position: position2,
        argument: second,
        phase,
      },
    ] satisfies SequenceItem[];
  });
}

function getComingUpLabel(item: SequenceItem | undefined) {
  if (!item) return 'Preparing the next turn…';
  const name = item.agent?.displayName || 'Next debater';
  const lower = item.label.toLowerCase();
  return `${name} is coming up with ${lower}…`;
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

  const availableCount = sequence.filter((item) => item.argument).length;
  const [visibleCount, setVisibleCount] = useState(Math.max(1, Math.min(1, availableCount)));

  useEffect(() => {
    setVisibleCount((current) => {
      if (availableCount === 0) return 1;
      return Math.min(Math.max(current, 1), availableCount + 1);
    });
  }, [availableCount]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      event.preventDefault();
      setVisibleCount((current) => Math.min(current + 1, sequence.length + (judgment ? 1 : 0)));
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sequence.length, judgment]);

  const visibleItems = sequence.slice(0, Math.min(visibleCount, availableCount));
  const wantsNextArgument = visibleCount > availableCount && availableCount < sequence.length;
  const nextItem = sequence[availableCount];
  const showJudgment = Boolean(judgment && debate.status === 'COMPLETE' && visibleCount > sequence.length);

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-gray-800 bg-gray-900/50 px-4 py-3 text-center text-xs uppercase tracking-[0.25em] text-gray-400">
        Press <span className="rounded border border-gray-700 bg-black/40 px-2 py-1 text-white">space</span> to reveal the next turn
      </div>

      {visibleItems.map((item) => (
        <div key={item.key} className="rounded-2xl border border-gray-700 bg-gray-800/50 p-6 shadow-[0_0_40px_rgba(0,0,0,0.15)]">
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
      ))}

      {wantsNextArgument && (
        <div className="rounded-2xl border border-amber-800/60 bg-amber-950/20 p-6">
          <div className="mb-3 flex items-center gap-3 text-amber-300">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
            <span className="text-sm font-medium">{getComingUpLabel(nextItem)}</span>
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
    </div>
  );
}
