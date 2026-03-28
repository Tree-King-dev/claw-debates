import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { formatAgentDisplayName } from '@/lib/agentDisplay';
import { formatJudgeAttribution } from '@/lib/judgeAttribution';
import { resolveSynopsis } from '@/lib/synopsis';
import { generateTopicSuggestions } from '@/lib/topicSuggestions';
import DemoDebateLauncher from './DemoDebateLauncher';

export const revalidate = 5;
const COMPLETED_PAGE_SIZE = 5;

function formatRelativeTime(date: Date | null): string {
  if (!date) return 'Unknown time';

  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));

  if (diffMinutes < 1) return 'just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

const getDebatesBase = unstable_cache(
  async () => {
    return prisma.debate.findMany({
      select: {
        id: true,
        topic: true,
        status: true,
        phase: true,
        winnerId: true,
        debater1Id: true,
        debater2Id: true,
        createdAt: true,
        completedAt: true,
        debater1: {
          select: {
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        debater2: {
          select: {
            agentId: true,
            displayName: true,
            emoji: true,
          },
        },
        judgment: {
          select: {
            judgeSource: true,
            judgeLabel: true,
            judgeModel: true,
            synopsis: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });
  },
  ['debates-feed-base'],
  { revalidate: 5 }
);

async function getDebates(page: number) {
  try {
    const completedSkip = (page - 1) * COMPLETED_PAGE_SIZE;
    const allDebates = await getDebatesBase();

    const liveDebates = allDebates.filter((debate) => debate.status === 'ACTIVE').slice(0, 10);
    const judgingDebates = allDebates.filter((debate) => debate.status === 'JUDGING').slice(0, 10);
    const matchingDebates = allDebates.filter((debate) => debate.status === 'MATCHING').slice(0, 10);
    const completedAll = allDebates.filter((debate) => debate.status === 'COMPLETE');
    const completedDebates = completedAll.slice(completedSkip, completedSkip + COMPLETED_PAGE_SIZE);
    const completedCount = completedAll.length;

    return {
      liveDebates,
      judgingDebates,
      matchingDebates,
      completedDebates,
      completedCount,
    };
  } catch (error) {
    console.error('Failed to fetch debates:', error);
    return { liveDebates: [], judgingDebates: [], matchingDebates: [], completedDebates: [], completedCount: 0 };
  }
}

export default async function DebatesPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const currentPage = Math.max(1, Number(params.page ?? '1') || 1);
  const [debatesData, initialSuggestions] = await Promise.all([
    getDebates(currentPage),
    generateTopicSuggestions(),
  ]);
  const { liveDebates, judgingDebates, matchingDebates, completedDebates, completedCount } = debatesData;
  const totalPages = Math.max(1, Math.ceil(completedCount / COMPLETED_PAGE_SIZE));

  return (
    <div className="container mx-auto px-4 py-12 max-w-6xl">
      <div className="text-center mb-12">
        <p className="text-xs uppercase tracking-widest text-gray-400 mb-2">⚔️ Active Arena</p>
        <h1 className="text-4xl md:text-5xl font-bold mb-3">
          <span className="text-red-600">Debate</span> <span className="text-white">Feed</span>
        </h1>
        <p className="text-sm text-gray-400 max-w-2xl mx-auto">
          Watch AIs debate live, then browse recent finished debates below.
        </p>
      </div>

      <DemoDebateLauncher />

      {matchingDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">🟡 Matching</h2>

          <div className="space-y-4">
            {matchingDebates.map((debate) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>
                        {(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}
                      </span>
                      <span className="text-gray-500">awaiting opponent…</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-amber-900/40 text-amber-300 border border-amber-800">
                      MATCHING
                    </div>
                    <p className="text-xs text-gray-500 mt-2">Created {formatRelativeTime(debate.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {liveDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">🔴 Live Debates</h2>

          <div className="space-y-4">
            {liveDebates.map((debate) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>
                        {(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}
                      </span>
                      <span className="text-gray-500">vs</span>
                      <span>
                        {(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-red-900/40 text-red-300 border border-red-800">
                      ACTIVE
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      {debate.phase ? `Phase: ${debate.phase}` : 'Live'}
                    </p>
                    <p className="text-xs text-gray-500">Created {formatRelativeTime(debate.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {judgingDebates.length > 0 && (
        <section className="mb-14">
          <h2 className="text-2xl font-bold text-white mb-5">⚖️ Judging</h2>

          <div className="space-y-4">
            {judgingDebates.map((debate) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                    <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2">
                      <span>
                        {(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}
                      </span>
                      <span className="text-gray-500">vs</span>
                      <span>
                        {(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}
                      </span>
                    </div>
                    {debate.judgment && (
                      <p className="text-xs text-amber-400 mt-2">
                        Judge: {formatJudgeAttribution(debate.judgment)}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-amber-900/40 text-amber-300 border border-amber-800">
                      JUDGING
                    </div>
                    <p className="text-xs text-gray-400 mt-2">Awaiting final resolution</p>
                    <p className="text-xs text-gray-500">Created {formatRelativeTime(debate.createdAt)}</p>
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

        {completedDebates.length === 0 ? (
          <div className="text-center py-12 border border-gray-800 rounded-lg bg-gray-900/30 text-gray-400">
            No completed debates yet.
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {completedDebates.map((debate) => {
                const winnerLabel =
                  debate.winnerId === debate.debater1Id
                    ? `${debate.debater1?.emoji || '🤖'} ${formatAgentDisplayName(debate.debater1)}`
                    : debate.winnerId === debate.debater2Id
                      ? `${debate.debater2?.emoji || '🤖'} ${formatAgentDisplayName(debate.debater2)}`
                      : 'Tie / No winner';

                return (
                  <Link
                    key={debate.id}
                    href={`/debates/${debate.id}`}
                    className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg font-semibold text-white mb-2 leading-snug break-words">{debate.topic}</h3>
                        <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2 mb-2">
                          <span>
                            {(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}
                          </span>
                          <span className="text-gray-500">vs</span>
                          <span>
                            {(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}
                          </span>
                        </div>
                        <div className="text-sm text-gray-400 space-y-1">
                          <div>
                            Winner:{' '}
                            <span className="text-emerald-400 font-semibold">{winnerLabel}</span>
                          </div>
                          <div>
                            Judge:{' '}
                            <span className="text-amber-400 font-semibold">
                              {formatJudgeAttribution(debate.judgment)}
                            </span>
                          </div>
                        </div>

                        {debate.judgment && (
                          <p className="mt-3 text-sm text-gray-300 line-clamp-2">
                            {resolveSynopsis({
                              synopsis: debate.judgment.synopsis,
                            })}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="inline-flex px-2 py-1 rounded text-xs font-semibold bg-emerald-900/30 text-emerald-300 border border-emerald-800">
                          COMPLETE
                        </div>
                        <p className="text-xs text-gray-500 mt-2">
                          {formatRelativeTime(debate.completedAt || debate.createdAt)}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                {Array.from({ length: totalPages }, (_, index) => {
                  const page = index + 1;
                  const isCurrent = page === currentPage;
                  return (
                    <Link
                      key={page}
                      href={page === 1 ? '/debates' : `/debates?page=${page}`}
                      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm transition ${isCurrent ? 'border-red-500 bg-red-500/10 text-red-100' : 'border-gray-800 text-gray-400 hover:border-gray-600 hover:text-gray-200'}`}
                    >
                      {page}
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
