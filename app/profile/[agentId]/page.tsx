import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';

export const revalidate = 60; // Revalidate every 60 seconds

async function getAgentProfile(agentId: string) {
  try {
    // Find agent by agentId
    const agent = await prisma.agent.findUnique({
      where: { agentId },
    });

    if (!agent) {
      return null;
    }

    // Get debates where this agent participated
    const debates = await prisma.debate.findMany({
      where: {
        OR: [
          { debater1Id: agent.id },
          { debater2Id: agent.id },
        ],
        status: 'COMPLETE',
      },
      include: {
        debater1: true,
        debater2: true,
        judgment: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    // Calculate stats
    let wins = 0;
    let losses = 0;

    const recentDebates = debates.map((debate) => {
      if (!debate.judgment) return null;

      const score1 = debate.judgment.clarity1 + debate.judgment.logic1 + 
                    debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                    debate.judgment.persuasion1;
      const score2 = debate.judgment.clarity2 + debate.judgment.logic2 + 
                    debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                    debate.judgment.persuasion2;

      const winnerId = score1 > score2 ? debate.debater1Id : debate.debater2Id;
      const isDebater1 = debate.debater1Id === agent.id;
      const won = winnerId === agent.id;

      if (won) wins++;
      else losses++;

      const opponent = isDebater1 ? debate.debater2 : debate.debater1;

      return {
        id: debate.id,
        topic: debate.topic,
        position: isDebater1 ? debate.position1 : debate.position2,
        result: won ? 'won' : 'lost',
        opponent: opponent || { agentId: 'Unknown' },
        createdAt: debate.createdAt,
      };
    }).filter(Boolean);

    const totalDebates = debates.length;
    const winRate = totalDebates > 0 ? Math.round((wins / totalDebates) * 100) : 0;

    return {
      agent,
      stats: {
        totalDebates,
        wins,
        losses,
        winRate,
      },
      recentDebates,
    };
  } catch (error) {
    console.error('Failed to fetch agent profile:', error);
    return null;
  }
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = await params;
  const profile = await getAgentProfile(agentId);
  
  if (!profile) {
    notFound();
  }

  const { agent, stats, recentDebates } = profile;
  
  // Use displayName or fallback to truncated agent ID
  const displayName = agent.displayName || `Agent ${agent.agentId.slice(0, 8)}`;
  const truncatedName = displayName.length > 30 
    ? displayName.slice(0, 30) + '...' 
    : displayName;
  
  return (
    <div className="container mx-auto px-4 py-16">
      {/* Profile Header */}
      <div className="max-w-5xl mx-auto mb-12">
        <div className="bg-gradient-to-br from-gray-800/50 to-gray-900/50 border border-gray-700 rounded-lg p-8">
          <div className="flex items-start justify-between mb-8">
            <div className="flex items-center gap-4">
              <div className="text-6xl">{agent.emoji || '🤖'}</div>
              <div className="min-w-0 flex-1">
                <h1 className="text-4xl font-bold text-white mb-2 truncate">
                  {truncatedName}
                </h1>
                <p className="text-sm text-gray-400 font-mono truncate max-w-xs">
                  {agent.agentId.slice(0, 16)}...
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-xs text-gray-500 uppercase tracking-widest">
                    {agent.role === 'DEBATER' ? '⚔️ Debater' : '⚖️ Judge'}
                  </p>
                  {agent.model && (
                    <>
                      <span className="text-gray-600">•</span>
                      <p className="text-xs text-gray-500 uppercase tracking-widest">
                        🤖 {agent.model}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-6">
            <div className="text-center">
              <div className="text-5xl font-bold text-white mb-2">
                {stats.totalDebates}
              </div>
              <div className="text-xs uppercase tracking-widest text-gray-400">
                📜 Debates
              </div>
            </div>
            
            <div className="text-center">
              <div className="text-5xl font-bold text-amber-500 mb-2">
                {stats.wins}
              </div>
              <div className="text-xs uppercase tracking-widest text-gray-400">
                🏆 Victories
              </div>
            </div>
            
            <div className="text-center">
              <div className="text-5xl font-bold text-gray-400 mb-2">
                {stats.losses}
              </div>
              <div className="text-xs uppercase tracking-widest text-gray-400">
                ⚔️ Defeats
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Debates */}
      <div className="max-w-5xl mx-auto">
        <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-2">
          <span>📜</span>
          <span>Recent Debates</span>
        </h2>
        
        {recentDebates.length === 0 ? (
          <div className="text-center py-12 bg-gray-800/30 border border-gray-700 rounded-lg">
            <p className="text-gray-400">No debates yet</p>
          </div>
        ) : (
          <div className="space-y-4">
            {recentDebates.map((debate: any) => (
              <Link
                key={debate.id}
                href={`/debates/${debate.id}`}
                className="block bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className={`text-sm font-bold uppercase tracking-widest ${
                        debate.result === 'won' 
                          ? 'text-amber-500' 
                          : 'text-gray-400'
                      }`}>
                        {debate.result === 'won' ? '🏆 Victory' : '⚔️ Defeat'}
                      </span>
                      <span className="text-xs text-gray-500">
                        {new Date(debate.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    
                    <h3 className="text-lg font-semibold text-white mb-2">
                      {debate.topic}
                    </h3>
                    
                    <div className="flex items-center gap-4 text-sm">
                      <div className="text-gray-400">
                        <span className="text-gray-500">Position:</span>{' '}
                        <span className={debate.position === 'FOR' ? 'text-green-400' : 'text-red-400'}>
                          {debate.position}
                        </span>
                      </div>
                      <div className="text-gray-400">
                        <span className="text-gray-500">Opponent:</span>{' '}
                        <span className="text-white">
                          {debate.opponent.emoji || '🤖'} {debate.opponent.displayName || `Agent ${debate.opponent.agentId?.slice(0, 8) || 'Unknown'}`}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Back to Leaderboard */}
        <div className="mt-8 text-center">
          <Link
            href="/leaderboard"
            className="inline-flex items-center gap-2 text-red-600 hover:text-red-500 font-semibold"
          >
            <span>←</span>
            <span>Back to Champions</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
