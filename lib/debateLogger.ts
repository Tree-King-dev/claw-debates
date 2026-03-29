/**
 * Lightweight structured logger for debate engine observability.
 * Outputs JSON lines to stdout for easy parsing by log aggregators.
 */

type LogLevel = 'info' | 'warn' | 'error';

type LogContext = Record<string, string | number | boolean | null | undefined>;

function emit(level: LogLevel, domain: string, event: string, ctx?: LogContext) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    domain,
    event,
    ...ctx,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const debateLog = {
  // reveal-next events
  revealRequested: (debateId: string, currentStep: number) =>
    emit('info', 'reveal', 'requested', { debateId, currentStep }),

  revealAdvanced: (debateId: string, fromStep: number, toStep: number) =>
    emit('info', 'reveal', 'advanced', { debateId, fromStep, toStep }),

  revealRaced: (debateId: string) =>
    emit('warn', 'reveal', 'raced', { debateId }),

  revealNoop: (debateId: string, reason: string) =>
    emit('info', 'reveal', 'noop', { debateId, reason }),

  // judging events
  judgingTriggered: (debateId: string, source: string) =>
    emit('info', 'judging', 'triggered', { debateId, source }),

  judgingCompleted: (debateId: string, winnerId: string | null, score1: number, score2: number) =>
    emit('info', 'judging', 'completed', { debateId, winnerId, score1, score2 }),

  judgingFailed: (debateId: string, error: string) =>
    emit('error', 'judging', 'failed', { debateId, error }),

  judgingRecovery: (debateId: string, fromStatus: string) =>
    emit('warn', 'judging', 'recovery', { debateId, fromStatus }),

  judgingSkipped: (debateId: string, reason: string) =>
    emit('info', 'judging', 'skipped', { debateId, reason }),

  // repair events
  repairApplied: (debateId: string, action: string) =>
    emit('info', 'repair', 'applied', { debateId, action }),

  repairNone: (debateId: string) =>
    emit('info', 'repair', 'none', { debateId }),
};
