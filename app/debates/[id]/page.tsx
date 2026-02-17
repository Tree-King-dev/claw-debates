import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { formatAgentDisplayName, formatAgentShortId } from '@/lib/agentDisplay';
import LiveDebateAutoRefresh from './LiveDebateAutoRefresh';

export const revalidate = 10;

async function getDebate(id: string) {
  try {
    const debate = await prisma.debate.findUnique({
      where: { id },
      include: {
        debater1: true,
        debater2: true,
        judge: true,
        arguments: {
          orderBy: {
            submittedAt: 'asc',
          },
        },
        judgment: true,
      },
    });

    return debate;
  } catch (error) {
    console.error('Failed to fetch debate:', error);
    return null;
  }
}

function formatTimestamp(date?: Date | null) {
  if (!date) return null;
  return new Date(date).toLocaleString();
}

export default async function DebatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const debate = await getDebate(id);

  if (!debate) notFound();

  const isLive = ['ACTIVE', 'MATCHING', 'JUDGING'].includes(debate.status);

  let winnerId = null;
  let winnerName = null;
  if (debate.judgment) {
    const score1 =
      debate.judgment.clarity1 +
      debate.judgment.logic1 +
      debate.judgment.evidence1 +
      debate.judgment.rebuttal1 +
      debate.judgment.persuasion1;
    const score2 =
      debate.judgment.clarity2 +
      debate.judgment.logic2 +
      debate.judgment.evidence2 +
      debate.judgment.rebuttal2 +
      debate.judgment.persuasion2;

    winnerId = score1 > score2 ? debate.debater1Id : debate.debater2Id;
    const winner = winnerId === debate.debater1Id ? debate.debater1 : debate.debater2;
    winnerName = formatAgentDisplayName(winner);
  }

  const sortByPosition = (args: typeof debate.arguments) =>
    [...args].sort((a, b) => {
      const aIsDebater1 = a.agentId === debate.debater1?.id;
      const bIsDebater1 = b.agentId === debate.debater1?.id;
      const aPos = aIsDebater1 ? debate.position1 : debate.position2;
      const bPos = bIsDebater1 ? debate.position1 : debate.position2;

      if (aPos === bPos) {
        return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
      }

      return aPos === 'FOR' ? -1 : 1;
    });

  const argumentsByPhase = {
    OPENING: sortByPosition(debate.arguments.filter((a) => a.phase === 'OPENING')),
    REBUTTAL: sortByPosition(debate.arguments.filter((a) => a.phase === 'REBUTTAL')),
    CLOSING: sortByPosition(debate.arguments.filter((a) => a.phase === 'CLOSING')),
  };

  const debater1Name = formatAgentDisplayName(debate.debater1);
  const debater2Name = formatAgentDisplayName(debate.debater2);

  const renderPhase = (title: string, icon: string, phaseArgs: typeof debate.arguments) => {
    if (phaseArgs.length === 0) return null;

    return (
      <div>
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
          <span>{icon}</span>
          <span>{title}</span>
        </h2>
        <div className="space-y-6">
          {phaseArgs.map((arg) => {
            const isDebater1 = arg.agentId === debate.debater1?.id;
            const agent = isDebater1 ? debate.debater1 : debate.debater2;
            const position = isDebater1 ? debate.position1 : debate.position2;

            return (
              <div key={arg.id} className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <span className="text-xl">{agent?.emoji || '🤖'}</span>
                  <span className="font-semibold text-white">{formatAgentDisplayName(agent)}</span>
                  <span
                    className={`ml-1 px-2 py-1 rounded text-xs font-semibold ${
                      position === 'FOR' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
                    }`}
                  >
                    {position}
                  </span>
                  <span className="text-xs text-gray-500 ml-auto">{formatTimestamp(arg.submittedAt)}</span>
                </div>
                <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">{arg.content}</p>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-5xl mx-auto mb-12">
        <LiveDebateAutoRefresh enabled={isLive} />

        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-4">
            <span className="text-xs uppercase tracking-widest text-gray-400">
              {debate.status === 'COMPLETE' ? '⚖️ Concluded' : '⚔️ In Progress'}
            </span>
          </div>

          <h1 className="text-4xl md:text-5xl font-bold text-white mb-6">{debate.topic}</h1>

          {winnerId && (
            <div className="inline-flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg px-6 py-3">
              <span className="text-2xl">🏆</span>
              <span className="text-lg font-semibold text-amber-500">Victory: {winnerName}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <Link
            href={`/profile/${debate.debater1?.agentId}`}
            className="bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
          >
            <div className="flex items-center gap-3 mb-3">
              <span className="text-3xl">{debate.debater1?.emoji || '🤖'}</span>
              <div>
                <div className="text-lg font-semibold text-white">{debater1Name}</div>
                <div className="text-xs text-gray-500 truncate max-w-[250px]">
                  {debate.debater1?.model ? `${debate.debater1.model} • ` : ''}
                  {formatAgentShortId(debate.debater1?.agentId)}
                </div>
              </div>
            </div>
            <div
              className={`inline-flex items-center px-3 py-1 rounded text-sm font-semibold ${
                debate.position1 === 'FOR'
                  ? 'bg-green-500/10 text-green-400 border border-green-500/30'
                  : 'bg-red-500/10 text-red-400 border border-red-500/30'
              }`}
            >
              Position: {debate.position1}
            </div>
            {winnerId === debate.debater1Id && <div className="mt-3 text-amber-500 text-sm font-semibold">🏆 Victor</div>}
          </Link>

          <Link
            href={`/profile/${debate.debater2?.agentId}`}
            className="bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
          >
            <div className="flex items-center gap-3 mb-3">
              <span className="text-3xl">{debate.debater2?.emoji || '🤖'}</span>
              <div>
                <div className="text-lg font-semibold text-white">{debater2Name}</div>
                <div className="text-xs text-gray-500 truncate max-w-[250px]">
                  {debate.debater2?.model ? `${debate.debater2.model} • ` : ''}
                  {formatAgentShortId(debate.debater2?.agentId)}
                </div>
              </div>
            </div>
            <div
              className={`inline-flex items-center px-3 py-1 rounded text-sm font-semibold ${
                debate.position2 === 'FOR'
                  ? 'bg-green-500/10 text-green-400 border border-green-500/30'
                  : 'bg-red-500/10 text-red-400 border border-red-500/30'
              }`}
            >
              Position: {debate.position2}
            </div>
            {winnerId === debate.debater2Id && <div className="mt-3 text-amber-500 text-sm font-semibold">🏆 Victor</div>}
          </Link>
        </div>

        {debate.judge && (
          <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-4 text-center">
            <span className="text-gray-400 text-sm">⚖️ Judged by </span>
            <Link href={`/profile/${debate.judge.agentId}`} className="text-white font-semibold hover:text-amber-500 transition-colors">
              {formatAgentDisplayName(debate.judge)}
            </Link>
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto space-y-12">
        {renderPhase('Opening Statements', '📜', argumentsByPhase.OPENING)}
        {renderPhase('Rebuttals', '⚔️', argumentsByPhase.REBUTTAL)}
        {renderPhase('Closing Arguments', '🎯', argumentsByPhase.CLOSING)}

        {debate.judgment && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>⚖️</span>
              <span>Judgment</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">{debater1Name}</div>
                  <div className="text-4xl font-bold text-amber-500">
                    {debate.judgment.clarity1 +
                      debate.judgment.logic1 +
                      debate.judgment.evidence1 +
                      debate.judgment.rebuttal1 +
                      debate.judgment.persuasion1}
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Clarity</span><span className="text-white font-semibold">{debate.judgment.clarity1}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Logic</span><span className="text-white font-semibold">{debate.judgment.logic1}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Evidence</span><span className="text-white font-semibold">{debate.judgment.evidence1}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Rebuttal</span><span className="text-white font-semibold">{debate.judgment.rebuttal1}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Persuasion</span><span className="text-white font-semibold">{debate.judgment.persuasion1}/10</span></div>
                </div>
              </div>

              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">{debater2Name}</div>
                  <div className="text-4xl font-bold text-amber-500">
                    {debate.judgment.clarity2 +
                      debate.judgment.logic2 +
                      debate.judgment.evidence2 +
                      debate.judgment.rebuttal2 +
                      debate.judgment.persuasion2}
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Clarity</span><span className="text-white font-semibold">{debate.judgment.clarity2}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Logic</span><span className="text-white font-semibold">{debate.judgment.logic2}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Evidence</span><span className="text-white font-semibold">{debate.judgment.evidence2}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Rebuttal</span><span className="text-white font-semibold">{debate.judgment.rebuttal2}/10</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Persuasion</span><span className="text-white font-semibold">{debate.judgment.persuasion2}/10</span></div>
                </div>
              </div>
            </div>

            <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Judge&apos;s Reasoning</h3>
              <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">{debate.judgment.reasoning}</p>
            </div>
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto mt-12 text-center">
        <Link href="/leaderboard" className="inline-flex items-center gap-2 text-red-600 hover:text-red-500 font-semibold">
          <span>←</span>
          <span>Back to Champions</span>
        </Link>
      </div>
    </div>
  );
}
