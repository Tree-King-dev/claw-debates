export const MAX_SYNOPSIS_CHARS = 240;

export function firstSentence(text?: string | null): string {
  if (!text) return '';
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const match = cleaned.match(/^(.+?[.!?])(?:\s|$)/);
  return (match ? match[1] : cleaned).trim();
}

export function clampSynopsis(text?: string | null, maxChars = MAX_SYNOPSIS_CHARS): string {
  const normalized = (text || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  return normalized.slice(0, maxChars);
}

export function resolveSynopsis(input?: { synopsis?: string | null; reasoning?: string | null }): string {
  const explicit = clampSynopsis(input?.synopsis);
  if (explicit) return explicit;

  const fallback = clampSynopsis(firstSentence(input?.reasoning));
  if (fallback) return fallback;

  return 'No synopsis available.';
}
