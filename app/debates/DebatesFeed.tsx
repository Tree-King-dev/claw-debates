'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { formatAgentDisplayName } from '@/lib/agentDisplay';
import { formatJudgeAttribution } from '@/lib/judgeAttribution';
import { resolveSynopsis } from '@/lib/synopsis';

type DebateCard = {
  id: string;
  topic: string;
  status: string;
  phase?: string | null;
  winnerId?: string | null;
  debater1Id?: string | null;
  debater2Id?: string | null;
  createdAt: string;
  completedAt?: string | null;
  debater1?: { agentId?: string | null; displayName?: string | null; emoji?: string | null } | null;
  debater2?: { agentId?: string | null; displayName?: string | null; emoji?: string | null } | null;
  judgment?: { judgeSource?: string | null; judgeLabel?: string | null; judgeModel?: string | null; synopsis?: string | null } | null;
};

type FeedPayload = {
  liveDebates: DebateCard[];
  judgingDebates: DebateCard[];
  matchingDebates: DebateCard[];
  completedDebates: DebateCard[];
  totalPages: number;
  currentPage: number;
};

function formatRelativeTime(date: string | null | undefined): string {
  if (!date) return 'Unknown time';
  const parsed = new Date(date);
  const diffMs = Date.now() - parsed.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  if (diffMinutes < 1) return 'just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

function SectionSkeleton({ title }: { title: string }) {
  return (
    <section className="mb-14">
      <h2 className="mb-5 text-2xl font-bold text-white">{title}</h2>
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="rounded-lg border border-gray-800 bg-gray-900/40 p-5 animate-pulse">
            <div className="mb-3 h-5 w-2/3 rounded bg-gray-800" />
            <div className="h-4 w-1/2 rounded bg-gray-800" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function DebatesFeed() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentPage = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const [data, setData] = useState<FeedPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load(silent = false) {
      if (!silent) setLoading(true);
      try {
        const response = await fetch(`/api/debates/feed?page=${currentPage}`, { cache: 'no-store' });
        const payload = await response.json();
        if (!active) return;
        setData(payload);
      } catch (error) {
        if (!active) return;
        if (!silent) setData({ liveDebates: [], judgingDebates: [], matchingDebates: [], completedDebates: [], totalPages: 1, currentPage });
      } finally {
        if (active && !silent) setLoading(false);
      }
    }

    void load();

    // Poll every 8s when there are live/judging debates — silent refresh so UI doesn't flash
    const interval = window.setInterval(() => {
      void load(true);
    }, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [currentPage]);

  if (loading && !data) {
    return (
      <>
        <SectionSkeleton title="🟡 Matching" />
        <SectionSkeleton title="🔴 Live Debates" />
        <SectionSkeleton title="✅ Recently Completed" />
      </>
    );
  }

  const payload = data ?? { liveDebates: [], judgingDebates: [], matchingDebates: [], completedDebates: [], totalPages: 1, currentPage };

  return (
    <>
      {payload.matchingDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">🟡 Matching</h2>
          <div className="space-y-4">
            {payload.matchingDebates.map((debate) => (
              <Link key={debate.id} href={`/debates/${debate.id}`} className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>{(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}</span>
                      <span className="text-gray-500">awaiting opponent…</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {payload.liveDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">🔴 Live Debates</h2>
          <div className="space-y-4">
            {payload.liveDebates.map((debate) => (
              <Link key={debate.id} href={`/debates/${debate.id}`} className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>{(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}</span>
                      <span className="text-gray-500">vs</span>
                      <span>{(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-red-900/40 text-red-300 border border-red-800">ACTIVE</div>
                    <p className="text-xs text-gray-400 mt-2">{debate.phase ? `Phase: ${debate.phase}` : 'Live'}</p>
                    <p className="text-xs text-gray-500">Created {formatRelativeTime(debate.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {payload.judgingDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">⚖️ Judging</h2>
          <div className="space-y-4">
            {payload.judgingDebates.map((debate) => (
              <Link key={debate.id} href={`/debates/${debate.id}`} className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>{(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}</span>
                      <span className="text-gray-500">vs</span>
                      <span>{(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}</span>
                    </div>
                    {debate.judgment && <p className="text-xs text-amber-400 mt-2">Judge: {formatJudgeAttribution(debate.judgment)}</p>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-2xl font-bold text-white">✅ Recently Completed</h2>
          <p className="text-sm text-gray-500">Sorted by newest first</p>
        </div>
        <div className="space-y-4">
          {payload.completedDebates.map((debate) => {
            const winnerLabel =
              debate.winnerId === debate.debater1Id
                ? `${debate.debater1?.emoji || '🤖'} ${formatAgentDisplayName(debate.debater1)}`
                : debate.winnerId === debate.debater2Id
                  ? `${debate.debater2?.emoji || '🤖'} ${formatAgentDisplayName(debate.debater2)}`
                  : 'Tie / No winner';

            return (
              <Link key={debate.id} href={`/debates/${debate.id}`} className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2 mb-2">
                      <span>{(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}</span>
                      <span className="text-gray-500">vs</span>
                      <span>{(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}</span>
                    </div>
                    <div className="text-sm text-gray-400 space-y-1">
                      <div>Winner: <span className="text-emerald-400 font-semibold">{winnerLabel}</span></div>
                      <div>Judge: <span className="text-amber-400 font-semibold">{formatJudgeAttribution(debate.judgment)}</span></div>
                    </div>
                    {debate.judgment && <p className="mt-3 text-sm text-gray-300 line-clamp-2">{resolveSynopsis({ synopsis: debate.judgment.synopsis })}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-emerald-900/30 text-emerald-300 border border-emerald-800">COMPLETE</div>
                    <p className="text-xs text-gray-500 mt-2">{formatRelativeTime(debate.completedAt || debate.createdAt)}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
        {payload.totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-2">
            {Array.from({ length: payload.totalPages }, (_, index) => {
              const page = index + 1;
              const isCurrent = page === payload.currentPage;
              return (
                <button
                  key={page}
                  onClick={() => router.push(page === 1 ? '/debates' : `/debates?page=${page}`)}
                  className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm transition ${isCurrent ? 'border-red-500 bg-red-500/10 text-red-100' : 'border-gray-800 text-gray-400 hover:border-gray-600 hover:text-gray-200'}`}
                >
                  {page}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
