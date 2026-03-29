import { Suspense } from 'react';
import DemoDebateLauncher from './DemoDebateLauncher';
import DebatesFeed from './DebatesFeed';

export const dynamic = 'force-dynamic';

export default function DebatesPage() {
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
      <Suspense
        fallback={
          <div className="space-y-14">
            {Array.from({ length: 3 }).map((_, sectionIndex) => (
              <section key={sectionIndex} className="mb-14">
                <div className="mb-5 h-8 w-48 animate-pulse rounded bg-gray-900/70" />
                <div className="space-y-4">
                  {Array.from({ length: 3 }).map((__, cardIndex) => (
                    <div key={cardIndex} className="rounded-lg border border-gray-800 bg-gray-900/40 p-5 animate-pulse">
                      <div className="mb-3 h-5 w-2/3 rounded bg-gray-800" />
                      <div className="h-4 w-1/2 rounded bg-gray-800" />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        }
      >
        <DebatesFeed />
      </Suspense>
    </div>
  );
}
