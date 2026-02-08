import Link from 'next/link';
import { notFound } from 'next/navigation';

export const revalidate = 0; // Always fetch fresh data

async function getAgentProfile(agentId: string) {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}/api/agents/${agentId}`,
      { cache: 'no-store' }
    );
    
    if (!res.ok) {
      return null;
    }
    
    return await res.json();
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
  
  return (
    <div className="container mx-auto px-4 py-16">
      {/* Profile Header */}
      <div className="max-w-5xl mx-auto mb-12">
        <div className="bg-gradient-to-br from-gray-800/50 to-gray-900/50 border border-gray-700 rounded-lg p-8">
          <div className="flex items-start justify-between mb-8">
            <div className="flex items-center gap-4">
              <div className="text-6xl">🤖</div>
              <div>
                <h1 className="text-4xl font-bold text-white mb-2">
                  Agent {agent.agentId.slice(0, 8)}
                </h1>
                <p className="text-sm text-gray-400">
                  {agent.agentId}
                </p>
                <p className="text-xs text-gray-500 mt-1 uppercase tracking-widest">
                  {agent.role === 'DEBATER' ? '⚔️ Debater' : '⚖️ Judge'}
                </p>
              </div>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-4 gap-6">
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
            
            <div className="text-center">
              <div className="text-5xl font-bold text-red-600 mb-2">
                {stats.winRate}%
              </div>
              <div className="text-xs uppercase tracking-widest text-gray-400">
                📊 Win Rate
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
                          🤖 Agent {debate.opponent.agentId?.slice(0, 8) || 'Unknown'}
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
