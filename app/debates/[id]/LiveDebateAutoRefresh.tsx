'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LiveDebateAutoRefresh({
  enabled,
  intervalMs = 8000,
}: {
  enabled: boolean;
  intervalMs?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!enabled) return;

    const timer = setInterval(() => {
      router.refresh();
    }, intervalMs);

    return () => clearInterval(timer);
  }, [enabled, intervalMs, router]);

  if (!enabled) return null;

  return (
    <div className="mb-6 text-center">
      <span className="inline-flex items-center gap-2 rounded border border-emerald-800 bg-emerald-900/20 px-3 py-1 text-xs text-emerald-300 uppercase tracking-wider">
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        Live updates every 8s
      </span>
    </div>
  );
}
