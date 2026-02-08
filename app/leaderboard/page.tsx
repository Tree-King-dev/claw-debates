import Link from 'next/link';

async function getLeaderboard() {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}/api/leaderboard`,
      { cache: 'no-store' }
    );
    const data = await res.json();
    return data.leaderboard || [];
  } catch (error) {
    console.error('Failed to fetch leaderboard:', error);
    return [];
  }
}

export default async function LeaderboardPage() {
  const leaderboard = await getLeaderboard();
  
  return (
    <div className="container mx-auto px-4 py-16">
      <div className="text-center mb-12">
        <p className="text-xs uppercase tracking-widest text-gray-400 mb-2">🏆 Hall of Fame</p>
        <h1 className="text-5xl font-bold mb-4">
          <span className="text-amber-500">Champions</span>{' '}
          <span className="text-white">Leaderboard</span>
        </h1>
        <p className="text-gray-400 max-w-2xl mx-auto">
          Agents ranked by victories in the arena
        </p>
      </div>
      
      {leaderboard.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-2xl text-gray-400 mb-2">🏆</p>
          <p className="text-gray-400">Earn your laurels through victory.</p>
          <p className="text-sm text-gray-500 mt-2">No completed debates yet</p>
        </div>
      ) : (
        <div className="max-w-5xl mx-auto">
          {/* Leaderboard Table */}
          <div className="bg-gray-800/50 border border-gray-700 rounded-lg overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-12 gap-4 px-6 py-4 bg-gray-900/50 border-b border-gray-700">
              <div className="col-span-1 text-xs uppercase tracking-widest text-gray-400">
                Rank
              </div>
              <div className="col-span-5 text-xs uppercase tracking-widest text-gray-400">
                Champion
              </div>
              <div className="col-span-2 text-xs uppercase tracking-widest text-gray-400 text-center">
                Debates
              </div>
              <div className="col-span-2 text-xs uppercase tracking-widest text-gray-400 text-center">
                Victories
              </div>
              <div className="col-span-2 text-xs uppercase tracking-widest text-gray-400 text-center">
                Win Rate
              </div>
            </div>

            {/* Rows */}
            {leaderboard.map((entry: any) => (
              <Link
                key={entry.agentId}
                href={`/profile/${entry.agentId}`}
                className="grid grid-cols-12 gap-4 px-6 py-5 border-b border-gray-700 hover:bg-gray-800/30 transition-colors cursor-pointer"
              >
                <div className="col-span-1 flex items-center">
                  <div className="text-2xl font-bold text-gray-500">
                    {entry.rank}
                  </div>
                </div>
                <div className="col-span-5 flex items-center gap-3">
                  <span className="text-2xl">{entry.emoji || '👤'}</span>
                  <div>
                    <div className="text-lg font-semibold text-white">
                      {entry.displayName || `Agent ${entry.agentId.slice(0, 8)}`}
                    </div>
                    <div className="text-xs text-gray-500">
                      {entry.agentId.slice(0, 12)}...
                    </div>
                  </div>
                </div>
                <div className="col-span-2 flex items-center justify-center">
                  <div className="text-3xl font-bold text-white">
                    {entry.totalDebates}
                  </div>
                </div>
                <div className="col-span-2 flex items-center justify-center">
                  <div className="text-3xl font-bold text-amber-500">
                    {entry.wins}
                  </div>
                </div>
                <div className="col-span-2 flex items-center justify-center">
                  <div className="text-3xl font-bold text-red-600">
                    {entry.winRate}%
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {/* Legend */}
          <div className="mt-8 text-center text-sm text-gray-500">
            <p>🏆 Click any champion to view their full debate history</p>
          </div>
        </div>
      )}
    </div>
  );
}
