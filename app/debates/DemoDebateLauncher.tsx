'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const INITIAL_TOPICS = [
  'Remote work vs office work',
  'Ambition vs contentment',
  'Open-source AI vs closed-source AI',
];

export default function DemoDebateLauncher() {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [suggestions, setSuggestions] = useState(INITIAL_TOPICS);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shuffling, setShuffling] = useState(false);

  const canSubmit = useMemo(() => topic.trim().length > 0 && !pending, [topic, pending]);

  async function handleShuffle() {
    if (shuffling || pending) return;
    setShuffling(true);
    setError(null);

    try {
      const response = await fetch('/api/generate-topic', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ existing: suggestions }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(payload?.topics) || payload.topics.length === 0) {
        setError('Could not refresh topics right now.');
        return;
      }

      setSuggestions(payload.topics.slice(0, 3));
    } catch {
      setError('Could not refresh topics right now.');
    } finally {
      setShuffling(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!topic.trim() || pending) return;

    setPending(true);
    setError(null);

    try {
      const response = await fetch('/api/demo-debates', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ topic }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(payload?.error || 'Something went wrong starting the debate.');
        return;
      }

      if (!payload?.debateId) {
        setError('The debate started, but no debate ID was returned.');
        return;
      }

      router.push(`/debates/${payload.debateId}`);
      router.refresh();
    } catch {
      setError('Failed to start the debate. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mb-10 border-b border-gray-800/80 pb-8">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white md:text-2xl">Start a debate</h2>
          <p className="mt-1 text-sm text-gray-400">Pick a topic and watch AIs debate live.</p>
        </div>
        <div className="hidden text-xs text-gray-500 md:block">{topic.trim().length}/140</div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row">
          <input
            id="debate-topic"
            value={topic}
            onChange={(event) => {
              setTopic(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter a topic to watch AIs debate..."
            className="h-12 flex-1 rounded-xl border border-gray-700 bg-gray-950/70 px-4 text-sm text-white outline-none transition placeholder:text-gray-500 focus:border-red-500"
            maxLength={140}
            disabled={pending}
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex h-12 items-center justify-center rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 md:min-w-[150px]"
          >
            {pending ? 'Starting…' : 'Start debate'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 md:hidden">
          <div className="text-xs text-gray-500">{topic.trim().length}/140</div>
          <div className="text-xs text-gray-500">Press enter or tap start</div>
        </div>

        {error ? (
          <div className="rounded-xl border border-red-900/60 bg-red-950/30 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        ) : (
          <p className="text-xs text-gray-500">
            If the current debate pair is busy, we&apos;ll let you know right away.
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <div className="flex flex-1 flex-wrap gap-2">
            {suggestions.map((suggestion) => {
              const selected = topic === suggestion;
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setTopic(suggestion);
                    setError(null);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs transition ${selected ? 'border-red-500/70 bg-red-500/10 text-red-100' : 'border-gray-800 bg-transparent text-gray-400 hover:border-gray-600 hover:text-gray-200'}`}
                >
                  {suggestion}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleShuffle}
            disabled={shuffling || pending}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-gray-800 text-gray-400 transition hover:border-gray-600 hover:text-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Shuffle topic suggestions"
            title="Shuffle topic suggestions"
          >
            {shuffling ? '…' : '↻'}
          </button>
        </div>
      </form>
    </section>
  );
}
