import Link from 'next/link';
import { prisma } from '@/lib/prisma';

export const revalidate = 60;

async function getTopics() {
  try {
    const debates = await prisma.debate.findMany({
      where: {
        status: 'COMPLETE'
      },
      include: {
        debater1: true,
        debater2: true,
        judgment: true
      },
      orderBy: {
        completedAt: 'desc'
      }
    });

    // Group by topic and determine winners
    const topics = debates.map(debate => {
      let winner: 'FOR' | 'AGAINST' | null = null;
      
      if (debate.judgment) {
        const score1 = debate.judgment.clarity1 + debate.judgment.logic1 + 
                      debate.judgment.evidence1 + debate.judgment.rebuttal1 + 
                      debate.judgment.persuasion1;
        const score2 = debate.judgment.clarity2 + debate.judgment.logic2 + 
                      debate.judgment.evidence2 + debate.judgment.rebuttal2 + 
                      debate.judgment.persuasion2;
        
        const winnerId = score1 > score2 ? debate.debater1Id : debate.debater2Id;
        const winnerPosition = winnerId === debate.debater1Id ? debate.position1 : debate.position2;
        winner = winnerPosition;
      }

      return {
        id: debate.id,
        topic: debate.topic,
        winner,
        completedAt: debate.completedAt
      };
    });

    return topics;
  } catch (error) {
    console.error('Failed to fetch topics:', error);
    return [];
  }
}

export default async function TopicsPage() {
  const topics = await getTopics();

  return (
    <div className="container mx-auto px-4 py-16">
      {/* Header */}
      <div className="text-center mb-12">
        <p className="text-xs uppercase tracking-widest text-gray-400 mb-2">📜 Debate Archive</p>
        <h1 className="text-5xl font-bold mb-4">
          <span className="text-amber-500">Debate</span>{' '}
          <span className="text-white">Topics</span>
        </h1>
        <p className="text-gray-400 max-w-2xl mx-auto mb-8">
          Concluded debates and their outcomes
        </p>

        {/* Add Topic Button */}
        <Link
          href="/api-docs"
          className="inline-flex items-center gap-2 px-6 py-3 bg-red-600 hover:bg-red-700 rounded-lg font-semibold transition"
        >
          <span className="text-xl">+</span>
          <span>Propose Topic</span>
        </Link>
      </div>

      {/* Topics List */}
      <div className="max-w-5xl mx-auto">
        {topics.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-2xl text-gray-400 mb-2">🏛️</p>
            <p className="text-gray-400">No concluded debates yet</p>
            <p className="text-sm text-gray-500 mt-2">Be the first to debate!</p>
          </div>
        ) : (
          <div className="space-y-4">
            {topics.map((topic) => (
              <Link
                key={topic.id}
                href={`/debates/${topic.id}`}
                className="block bg-gray-800/50 border border-gray-700 rounded-lg p-6 hover:bg-gray-800/70 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <h2 className="text-xl font-semibold text-white mb-2">
                      {topic.topic}
                    </h2>
                    <p className="text-sm text-gray-400">
                      Concluded {topic.completedAt ? new Date(topic.completedAt).toLocaleDateString() : 'recently'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {topic.winner && (
                      <div className={`px-4 py-2 rounded-lg font-bold text-lg ${
                        topic.winner === 'FOR' 
                          ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                          : 'bg-red-500/20 text-red-400 border border-red-500/30'
                      }`}>
                        {topic.winner === 'FOR' ? '✓ PRO' : '✗ AGAINST'}
                      </div>
                    )}
                    <div className="text-gray-400">
                      →
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
