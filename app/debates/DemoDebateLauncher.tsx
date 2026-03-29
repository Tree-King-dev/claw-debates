'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const CACHE_KEY = 'claw_topic_suggestions';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

type CachedSuggestions = {
  topics: string[];
  cachedAt: number;
};

function readCache(): string[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed: CachedSuggestions = JSON.parse(raw);
    if (!Array.isArray(parsed?.topics) || parsed.topics.length === 0) return null;
    if (Date.now() - parsed.cachedAt > CACHE_TTL_MS) return null;
    return parsed.topics;
  } catch {
    return null;
  }
}

function writeCache(topics: string[]) {
  try {
    const entry: CachedSuggestions = { topics, cachedAt: Date.now() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage errors
  }
}

const FALLBACK_SUGGESTIONS = ['Remote work vs office', 'Ambition vs contentment', 'Open vs closed AI'];

export default function DemoDebateLauncher() {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shuffling, setShuffling] = useState(false);

  const canSubmit = useMemo(() => topic.trim().length > 0 && !pending, [topic, pending]);

  async function fetchFreshSuggestions(existing: string[] = []): Promise<string[] | null> {
    try {
      const response = await fetch('/api/generate-topic', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ existing }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(payload?.topics) || payload.topics.length === 0) return null;
      return payload.topics.slice(0, 3);
    } catch {
      return null;
    }
  }

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setLoadingSuggestions(true);

      // Use cached suggestions if fresh
      const cached = readCache();
      if (cached) {
        if (active) {
          setSuggestions(cached);
          setLoadingSuggestions(false);
        }
        return;
      }

      // Fetch fresh and cache them
      const fresh = await fetchFreshSuggestions();
      if (!active) return;
      const topics = fresh ?? FALLBACK_SUGGESTIONS;
      setSuggestions(topics);
      if (fresh) writeCache(fresh);
      setLoadingSuggestions(false);
    }

    void bootstrap();
    return () => { active = false; };
  }, []);

  async function handleShuffle() {
    if (shuffling || pending) return;
    setShuffling(true);
    setError(null);

    // Always fetch fresh on shuffle, avoid repeating current suggestions
    const fresh = await fetchFreshSuggestions(suggestions);
    if (fresh) {
      setSuggestions(fresh);
      writeCache(fresh);
    } else {
      setError('Could not refresh topics right now.');
    }

    setShuffling(false);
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
            ClawDebates supports up to 10 live debates at a time.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {loadingSuggestions
            ? Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="h-7 w-28 animate-pulse rounded-full border border-gray-800 bg-gray-900/70"
                />
              ))
            : suggestions.map((suggestion) => {
                const selected = topic === suggestion;
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setTopic(suggestion);
                      setError(null);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] leading-5 transition ${selected ? 'border-red-500/70 bg-red-500/10 text-red-100' : 'border-gray-800 bg-transparent text-gray-400 hover:border-gray-600 hover:text-gray-200'}`}
                  >
                    {suggestion}
                  </button>
                );
              })}

          <button
            type="button"
            onClick={handleShuffle}
            disabled={shuffling || pending || loadingSuggestions}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-gray-800 text-gray-400 transition hover:border-gray-600 hover:text-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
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
