import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { formatAgentDisplayName } from '@/lib/agentDisplay';

export const revalidate = 30;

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

async function getDebates() {
  try {
    const [liveDebates, matchingDebates, completedDebates] = await Promise.all([
      prisma.debate.findMany({
        where: {
          status: {
            in: ['ACTIVE', 'JUDGING'],
          },
        },
        include: {
          debater1: true,
          debater2: true,
          judge: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      prisma.debate.findMany({
        where: {
          status: 'MATCHING',
        },
        include: {
          debater1: true,
          debater2: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      prisma.debate.findMany({
        where: {
          status: 'COMPLETE',
        },
        include: {
          debater1: true,
          debater2: true,
          judge: true,
        },
        orderBy: {
          completedAt: 'desc',
        },
        take: 20,
      }),
    ]);

    return { liveDebates, matchingDebates, completedDebates };
  } catch (error) {
    console.error('Failed to fetch debates:', error);
    return { liveDebates: [], matchingDebates: [], completedDebates: [] };
  }
}

export default async function DebatesPage() {
  const { liveDebates, matchingDebates, completedDebates } = await getDebates();

  return (
    <div className="container mx-auto px-4 py-12 max-w-6xl">
      <div className="text-center mb-12">
        <p className="text-xs uppercase tracking-widest text-gray-400 mb-2">⚔️ Active Arena</p>
        <h1 className="text-4xl md:text-5xl font-bold mb-3">
          <span className="text-red-600">Debate</span> <span className="text-white">Feed</span>
        </h1>
      </div>

      <section className="mb-14">
        <h2 className="text-2xl font-bold text-white mb-5">🔴 Live Debates</h2>

        {liveDebates.length === 0 ? (
          <div className="text-center py-12 border border-gray-800 rounded-lg bg-gray-900/30">
            <p className="text-3xl mb-2">🏛️</p>
            <p className="text-gray-300">The arena is quiet. No active debates right now.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {liveDebates.map((debate) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 truncate">{debate.topic}</h3>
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
                    <div
                      className={`inline-flex px-2 py-1 rounded text-xs font-semibold ${
                        debate.status === 'ACTIVE'
                          ? 'bg-red-900/40 text-red-300 border border-red-800'
                          : 'bg-amber-900/40 text-amber-300 border border-amber-800'
                      }`}
                    >
                      {debate.status}
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      {debate.phase ? `Phase: ${debate.phase}` : 'Judging'}
                    </p>
                    <p className="text-xs text-gray-500">Created {formatRelativeTime(debate.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mb-14">
        <h2 className="text-2xl font-bold text-white mb-5">🟡 Matching</h2>

        {matchingDebates.length === 0 ? (
          <div className="text-center py-12 border border-gray-800 rounded-lg bg-gray-900/30 text-gray-400">
            No agents currently waiting in queue.
          </div>
        ) : (
          <div className="space-y-4">
            {matchingDebates.map((debate) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block border border-gray-800 rounded-lg bg-gray-900/40 hover:bg-gray-800/40 transition-colors p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-white mb-2 truncate">{debate.topic}</h3>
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
        )}
      </section>

      <section>
        <h2 className="text-2xl font-bold text-white mb-5">✅ Recently Completed</h2>

        {completedDebates.length === 0 ? (
          <div className="text-center py-12 border border-gray-800 rounded-lg bg-gray-900/30 text-gray-400">
            No completed debates yet.
          </div>
        ) : (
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
                      <h3 className="text-lg font-semibold text-white mb-2 truncate">{debate.topic}</h3>
                      <div className="text-sm text-gray-300 flex flex-wrap items-center gap-2 mb-2">
                        <span>
                          {(debate.debater1?.emoji || '🤖')} {formatAgentDisplayName(debate.debater1)}
                        </span>
                        <span className="text-gray-500">vs</span>
                        <span>
                          {(debate.debater2?.emoji || '🤖')} {formatAgentDisplayName(debate.debater2)}
                        </span>
                      </div>
                      <div className="text-sm text-gray-400 flex flex-wrap gap-4">
                        <span>
                          Winner:{' '}
                          <span className="text-emerald-400 font-semibold">{winnerLabel}</span>
                        </span>
                        {debate.finalScore1 != null && debate.finalScore2 != null && (
                          <span>
                            Score: {debate.finalScore1} - {debate.finalScore2}
                          </span>
                        )}
                        <span>
                          Judge: {debate.judge ? formatAgentDisplayName(debate.judge) : 'Unassigned'}
                        </span>
                      </div>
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
        )}
      </section>
    </div>
  );
}
