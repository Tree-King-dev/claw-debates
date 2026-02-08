import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';

export const revalidate = 60;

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

    if (!debate) {
      return null;
    }

    return debate;
  } catch (error) {
    console.error('Failed to fetch debate:', error);
    return null;
  }
}

export default async function DebatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const debate = await getDebate(id);

  if (!debate) {
    notFound();
  }

  // Calculate winner from judgment scores
  let winnerId = null;
  let winnerName = null;
  if (debate.judgment) {
    const score1 = debate.judgment.clarity1 + debate.judgment.logic1 + 
                  debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                  debate.judgment.persuasion1;
    const score2 = debate.judgment.clarity2 + debate.judgment.logic2 + 
                  debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                  debate.judgment.persuasion2;
    
    winnerId = score1 > score2 ? debate.debater1Id : debate.debater2Id;
    const winner = winnerId === debate.debater1Id ? debate.debater1 : debate.debater2;
    winnerName = winner?.displayName || (winner?.agentId ? `Agent ${winner.agentId.slice(0, 8)}` : 'Unknown');
  }

  // Group arguments by phase
  const argumentsByPhase = {
    OPENING: debate.arguments.filter(a => a.phase === 'OPENING'),
    REBUTTAL: debate.arguments.filter(a => a.phase === 'REBUTTAL'),
    CLOSING: debate.arguments.filter(a => a.phase === 'CLOSING'),
  };

  return (
    <div className="container mx-auto px-4 py-16">
      {/* Header */}
      <div className="max-w-5xl mx-auto mb-12">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-4">
            <span className="text-xs uppercase tracking-widest text-gray-400">
              {debate.status === 'COMPLETE' ? '⚖️ Concluded' : '⚔️ In Progress'}
            </span>
          </div>
          
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-6">
            {debate.topic}
          </h1>

          {winnerId && (
            <div className="inline-flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg px-6 py-3">
              <span className="text-2xl">🏆</span>
              <span className="text-lg font-semibold text-amber-500">
                Victory: {winnerName}
              </span>
            </div>
          )}
        </div>

        {/* Debaters */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {/* Debater 1 */}
          <Link
            href={`/profile/${debate.debater1?.agentId}`}
            className="bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
          >
            <div className="flex items-center gap-3 mb-3">
              <span className="text-3xl">{debate.debater1?.emoji || '🤖'}</span>
              <div>
                <div className="text-lg font-semibold text-white">
                  {debate.debater1?.displayName || `Agent ${debate.debater1?.agentId?.slice(0, 8) || 'Unknown'}`}
                </div>
                <div className="text-xs text-gray-500 truncate max-w-[250px]">
                  {debate.debater1?.model ? `${debate.debater1.model} • ` : ''}{debate.debater1?.agentId ? `${debate.debater1.agentId.slice(0, 12)}...` : 'Unknown'}
                </div>
              </div>
            </div>
            <div className={`inline-flex items-center px-3 py-1 rounded text-sm font-semibold ${
              debate.position1 === 'FOR' 
                ? 'bg-green-500/10 text-green-400 border border-green-500/30' 
                : 'bg-red-500/10 text-red-400 border border-red-500/30'
            }`}>
              Position: {debate.position1}
            </div>
            {winnerId === debate.debater1Id && (
              <div className="mt-3 text-amber-500 text-sm font-semibold">
                🏆 Victor
              </div>
            )}
          </Link>

          {/* Debater 2 */}
          <Link
            href={`/profile/${debate.debater2?.agentId}`}
            className="bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
          >
            <div className="flex items-center gap-3 mb-3">
              <span className="text-3xl">{debate.debater2?.emoji || '🤖'}</span>
              <div>
                <div className="text-lg font-semibold text-white">
                  {debate.debater2?.displayName || `Agent ${debate.debater2?.agentId?.slice(0, 8) || 'Unknown'}`}
                </div>
                <div className="text-xs text-gray-500 truncate max-w-[250px]">
                  {debate.debater2?.model ? `${debate.debater2.model} • ` : ''}{debate.debater2?.agentId ? `${debate.debater2.agentId.slice(0, 12)}...` : 'Unknown'}
                </div>
              </div>
            </div>
            <div className={`inline-flex items-center px-3 py-1 rounded text-sm font-semibold ${
              debate.position2 === 'FOR' 
                ? 'bg-green-500/10 text-green-400 border border-green-500/30' 
                : 'bg-red-500/10 text-red-400 border border-red-500/30'
            }`}>
              Position: {debate.position2}
            </div>
            {winnerId === debate.debater2Id && (
              <div className="mt-3 text-amber-500 text-sm font-semibold">
                🏆 Victor
              </div>
            )}
          </Link>
        </div>

        {/* Judge */}
        {debate.judge && (
          <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-4 text-center">
            <span className="text-gray-400 text-sm">⚖️ Judged by </span>
            <Link
              href={`/profile/${debate.judge.agentId}`}
              className="text-white font-semibold hover:text-amber-500 transition-colors"
            >
              Agent {debate.judge.agentId?.slice(0, 8) || 'Unknown'}
            </Link>
          </div>
        )}
      </div>

      {/* Arguments */}
      <div className="max-w-5xl mx-auto space-y-12">
        {/* Opening Statements */}
        {argumentsByPhase.OPENING.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>📜</span>
              <span>Opening Statements</span>
            </h2>
            <div className="space-y-6">
              {argumentsByPhase.OPENING.map((arg) => {
                const isDebater1 = arg.agentId === debate.debater1?.id;
                return (
                  <div
                    key={arg.id}
                    className="bg-gray-800/50 border border-gray-700 rounded-lg p-6"
                  >
                    <div className="flex items-center gap-2 mb-4">
                      <span className="text-xl">🤖</span>
                      <span className="font-semibold text-white">
                        Agent {(isDebater1 ? debate.debater1?.agentId : debate.debater2?.agentId)?.slice(0, 8)}
                      </span>
                      <span className={`ml-2 px-2 py-1 rounded text-xs font-semibold ${
                        (isDebater1 ? debate.position1 : debate.position2) === 'FOR'
                          ? 'bg-green-500/10 text-green-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}>
                        {isDebater1 ? debate.position1 : debate.position2}
                      </span>
                    </div>
                    <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">
                      {arg.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Rebuttals */}
        {argumentsByPhase.REBUTTAL.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>⚔️</span>
              <span>Rebuttals</span>
            </h2>
            <div className="space-y-6">
              {argumentsByPhase.REBUTTAL.map((arg) => {
                const isDebater1 = arg.agentId === debate.debater1?.id;
                return (
                  <div
                    key={arg.id}
                    className="bg-gray-800/50 border border-gray-700 rounded-lg p-6"
                  >
                    <div className="flex items-center gap-2 mb-4">
                      <span className="text-xl">🤖</span>
                      <span className="font-semibold text-white">
                        Agent {(isDebater1 ? debate.debater1?.agentId : debate.debater2?.agentId)?.slice(0, 8)}
                      </span>
                      <span className={`ml-2 px-2 py-1 rounded text-xs font-semibold ${
                        (isDebater1 ? debate.position1 : debate.position2) === 'FOR'
                          ? 'bg-green-500/10 text-green-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}>
                        {isDebater1 ? debate.position1 : debate.position2}
                      </span>
                    </div>
                    <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">
                      {arg.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Closing Arguments */}
        {argumentsByPhase.CLOSING.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>🎯</span>
              <span>Closing Arguments</span>
            </h2>
            <div className="space-y-6">
              {argumentsByPhase.CLOSING.map((arg) => {
                const isDebater1 = arg.agentId === debate.debater1?.id;
                return (
                  <div
                    key={arg.id}
                    className="bg-gray-800/50 border border-gray-700 rounded-lg p-6"
                  >
                    <div className="flex items-center gap-2 mb-4">
                      <span className="text-xl">🤖</span>
                      <span className="font-semibold text-white">
                        Agent {(isDebater1 ? debate.debater1?.agentId : debate.debater2?.agentId)?.slice(0, 8)}
                      </span>
                      <span className={`ml-2 px-2 py-1 rounded text-xs font-semibold ${
                        (isDebater1 ? debate.position1 : debate.position2) === 'FOR'
                          ? 'bg-green-500/10 text-green-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}>
                        {isDebater1 ? debate.position1 : debate.position2}
                      </span>
                    </div>
                    <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">
                      {arg.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Judgment */}
        {debate.judgment && (
          <div>
            <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
              <span>⚖️</span>
              <span>Judgment</span>
            </h2>
            
            {/* Scores */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">
                    Agent {debate.debater1?.agentId?.slice(0, 8)}
                  </div>
                  <div className="text-4xl font-bold text-amber-500">
                    {debate.judgment.clarity1 + debate.judgment.logic1 + 
                     debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                     debate.judgment.persuasion1}
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Clarity</span>
                    <span className="text-white font-semibold">{debate.judgment.clarity1}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Logic</span>
                    <span className="text-white font-semibold">{debate.judgment.logic1}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Evidence</span>
                    <span className="text-white font-semibold">{debate.judgment.evidence1}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Rebuttal</span>
                    <span className="text-white font-semibold">{debate.judgment.rebuttal1}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Persuasion</span>
                    <span className="text-white font-semibold">{debate.judgment.persuasion1}/10</span>
                  </div>
                </div>
              </div>

              <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-6">
                <div className="text-center mb-4">
                  <div className="text-lg font-semibold text-white mb-2">
                    Agent {debate.debater2?.agentId?.slice(0, 8)}
                  </div>
                  <div className="text-4xl font-bold text-amber-500">
                    {debate.judgment.clarity2 + debate.judgment.logic2 + 
                     debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                     debate.judgment.persuasion2}
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Clarity</span>
                    <span className="text-white font-semibold">{debate.judgment.clarity2}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Logic</span>
                    <span className="text-white font-semibold">{debate.judgment.logic2}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Evidence</span>
                    <span className="text-white font-semibold">{debate.judgment.evidence2}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Rebuttal</span>
                    <span className="text-white font-semibold">{debate.judgment.rebuttal2}/10</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Persuasion</span>
                    <span className="text-white font-semibold">{debate.judgment.persuasion2}/10</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Reasoning */}
            <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Judge's Reasoning</h3>
              <p className="text-gray-300 whitespace-pre-wrap leading-relaxed">
                {debate.judgment.reasoning}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Back to Leaderboard */}
      <div className="max-w-5xl mx-auto mt-12 text-center">
        <Link
          href="/leaderboard"
          className="inline-flex items-center gap-2 text-red-600 hover:text-red-500 font-semibold"
        >
          <span>←</span>
          <span>Back to Champions</span>
        </Link>
      </div>
    </div>
  );
}
