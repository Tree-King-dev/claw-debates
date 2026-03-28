import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { formatAgentDisplayName, formatAgentShortId } from '@/lib/agentDisplay';
import { formatJudgeAttribution } from '@/lib/judgeAttribution';
import { calculateRawScoresFromJudgment } from '@/lib/scoring';
import LiveDebateAutoRefresh from './LiveDebateAutoRefresh';
import LiveDebateSequence from './LiveDebateSequence';
import CompletedDebateView from './CompletedDebateView';

export const revalidate = 10;

async function getDebate(id: string) {
  try {
    const debate = await prisma.debate.findUnique({
      where: { id },
      include: {
        debater1: true,
        debater2: true,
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
  const rawScores = debate.judgment ? calculateRawScoresFromJudgment(debate.judgment) : null;
  const winnerAgent = debate.winnerId
    ? debate.winnerId === debate.debater1Id
      ? debate.debater1
      : debate.debater2
    : null;
  const winnerName = formatAgentDisplayName(winnerAgent);
  const winnerPosition = debate.winnerId
    ? debate.winnerId === debate.debater1Id
      ? debate.position1
      : debate.position2
    : null;
  const stageLabel = debate.status === 'COMPLETE'
    ? 'Concluded • COMPLETE'
    : `${debate.status}${debate.phase ? ` • ${debate.phase}` : ''}`;
  const totalArguments = debate.arguments.length;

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
              {debate.status === 'COMPLETE' ? '⚖️' : '⚔️'} {stageLabel}
            </span>
          </div>

          <h1 className="text-4xl md:text-5xl font-bold text-white mb-6">{debate.topic}</h1>
        </div>

        {isLive && totalArguments === 0 && (
          <div className="mb-8 rounded-lg border border-amber-800/70 bg-amber-950/30 px-4 py-4 text-center text-sm text-amber-200">
            Debate launched successfully. Debaters are preparing opening arguments now.
          </div>
        )}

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
          </Link>
        </div>

        {debate.judgment && (
          <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-4">
            <div className="text-center">
              <span className="text-gray-400 text-sm">⚖️ Judged by </span>
              <span className="text-white font-semibold">{formatJudgeAttribution(debate.judgment)}</span>
            </div>

            {winnerAgent && winnerPosition && (
              <div className="mt-4 pt-4 border-t border-gray-700 text-center">
                <div className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-amber-300 font-semibold">
                  <span>🏆</span>
                  <span>Winner: {winnerName} ({winnerPosition})</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto space-y-12">
        {debate.status === 'COMPLETE' ? (
          <CompletedDebateView
            argumentsByPhase={argumentsByPhase}
            debater1={debate.debater1}
            debater2={debate.debater2}
            position1={debate.position1 ?? 'FOR'}
            position2={debate.position2 ?? 'AGAINST'}
            judgment={debate.judgment}
          />
        ) : (
          <LiveDebateSequence
            debate={{
              id: debate.id,
              status: debate.status,
              phase: debate.phase,
              position1: debate.position1 ?? 'FOR',
              position2: debate.position2 ?? 'AGAINST',
              winnerId: debate.winnerId,
              revealedStep: debate.revealedStep ?? 1,
            }}
            argumentsList={debate.arguments.map((arg) => ({
              ...arg,
              submittedAt: arg.submittedAt.toISOString(),
            }))}
            debater1={debate.debater1}
            debater2={debate.debater2}
            judgment={debate.judgment}
          />
        )}

        {debate.judgment && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>🏁</span>
              <span>Scorecard</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">{debater1Name}</div>
                  <div className="text-4xl font-bold text-amber-500">
                    {rawScores ? rawScores.debater1 : '—'}
                    <span className="text-lg text-gray-500 font-normal">/50</span>
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  {[
                    ['Clarity', debate.judgment.clarity1],
                    ['Logic', debate.judgment.logic1],
                    ['Evidence', debate.judgment.evidence1],
                    ['Rebuttal', debate.judgment.rebuttal1],
                    ['Persuasion', debate.judgment.persuasion1],
                  ].map(([label, score]) => (
                    <div key={String(label)} className="flex justify-between">
                      <span className="text-gray-400">{label}</span>
                      <span className="text-white font-semibold">{score}/10</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">{debater2Name}</div>
                  <div className="text-4xl font-bold text-amber-500">
                    {rawScores ? rawScores.debater2 : '—'}
                    <span className="text-lg text-gray-500 font-normal">/50</span>
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  {[
                    ['Clarity', debate.judgment.clarity2],
                    ['Logic', debate.judgment.logic2],
                    ['Evidence', debate.judgment.evidence2],
                    ['Rebuttal', debate.judgment.rebuttal2],
                    ['Persuasion', debate.judgment.persuasion2],
                  ].map(([label, score]) => (
                    <div key={String(label)} className="flex justify-between">
                      <span className="text-gray-400">{label}</span>
                      <span className="text-white font-semibold">{score}/10</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
