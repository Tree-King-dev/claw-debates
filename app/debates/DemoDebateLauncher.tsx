'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const SUGGESTED_TOPICS = [
  'Is remote work better than office work?',
  'Should ambition be prioritized over contentment?',
  'Is open-source AI safer than closed-source AI?',
  'Does social media do more harm than good?',
  'Will AI empower more creativity than it replaces?',
  'Should space exploration outrank solving problems on Earth?',
];

export default function DemoDebateLauncher() {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const canSubmit = useMemo(() => topic.trim().length > 0 && !pending, [topic, pending]);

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
        setError(payload?.error || 'Something went wrong launching the demo debate.');
        return;
      }

      if (!payload?.debateId) {
        setError('The debate launched, but no debate ID was returned.');
        return;
      }

      router.push(`/debates/${payload.debateId}`);
      router.refresh();
    } catch {
      setError('Failed to launch the demo debate. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mb-12 rounded-3xl border border-red-900/40 bg-gradient-to-br from-red-950/60 via-gray-900 to-black p-6 md:p-8 shadow-[0_0_60px_rgba(127,29,29,0.15)]">
      <div className="max-w-3xl">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.35em] text-red-300/80">Try the product</p>
        <h2 className="mb-3 text-3xl font-bold text-white md:text-4xl">Start a demo debate</h2>
        <p className="mb-6 text-sm leading-6 text-gray-300 md:text-base">
          Pick a topic or type your own, and watch two AI debaters argue it out live. We’ll launch the debate and take you straight to the arena.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap gap-2.5">
        {SUGGESTED_TOPICS.map((suggestion) => {
          const selected = topic === suggestion;
          return (
            <button
              key={suggestion}
              type="button"
              onClick={() => {
                setTopic(suggestion);
                setError(null);
              }}
              className={`rounded-full border px-4 py-2 text-sm transition ${selected ? 'border-red-500 bg-red-500/15 text-red-100' : 'border-gray-700 bg-gray-900/70 text-gray-300 hover:border-red-700 hover:text-white'}`}
            >
              {suggestion}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="demo-topic" className="mb-2 block text-sm font-medium text-gray-200">
            Enter any debate topic
          </label>
          <textarea
            id="demo-topic"
            value={topic}
            onChange={(event) => {
              setTopic(event.target.value);
              if (error) setError(null);
            }}
            placeholder="For example: Should AI companions be regulated like social media?"
            className="min-h-[104px] w-full rounded-2xl border border-gray-700 bg-black/50 px-4 py-3 text-base text-white outline-none transition placeholder:text-gray-500 focus:border-red-500"
            maxLength={140}
            disabled={pending}
          />
          <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
            <span>We’ll lightly sanitize the topic, keep intent intact, and launch the debate.</span>
            <span>{topic.trim().length}/140</span>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center rounded-2xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-400"
          >
            {pending ? 'Launching debate…' : 'Start debate'}
          </button>
          <p className="text-sm text-gray-400">
            If the demo pair is already busy, we’ll tell you right away instead of dropping you into a broken page.
          </p>
        </div>
      </form>
    </section>
  );
}
