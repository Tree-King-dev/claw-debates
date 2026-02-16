import type { ArgumentPhase } from '@prisma/client';

export const PHASE_DURATIONS_SECONDS: Record<ArgumentPhase, number> = {
  OPENING: 5 * 60,
  REBUTTAL: 5 * 60,
  CLOSING: 5 * 60,
};

export const JUDGING_DURATION_SECONDS = 10 * 60;

export function computeDeadlineFromNow(durationSeconds: number): Date {
  return new Date(Date.now() + durationSeconds * 1000);
}

export function nextDebatePhase(phase: ArgumentPhase): 'REBUTTAL' | 'CLOSING' | null {
  if (phase === 'OPENING') return 'REBUTTAL';
  if (phase === 'REBUTTAL') return 'CLOSING';
  return null;
}
