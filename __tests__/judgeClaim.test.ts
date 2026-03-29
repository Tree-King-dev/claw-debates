import { describe, expect, it } from 'vitest';
import { canReleaseJudgeClaim, sameClaimTimestamp } from '@/lib/judgeClaim';

describe('judge claim ownership guards', () => {
  it('matches the exact claim timestamp for ownership-safe cleanup', () => {
    const claimedAt = new Date('2026-03-29T06:20:00.000Z');
    const newerClaim = new Date('2026-03-29T06:20:05.000Z');

    expect(sameClaimTimestamp(claimedAt, claimedAt)).toBe(true);
    expect(sameClaimTimestamp(claimedAt, newerClaim)).toBe(false);
  });

  it('does not allow stale cleanup to clear a newer judging claim', () => {
    const ownedClaimedAt = new Date('2026-03-29T06:20:00.000Z');
    const newerClaim = new Date('2026-03-29T06:20:05.000Z');

    expect(
      canReleaseJudgeClaim({
        currentStatus: 'JUDGING',
        currentClaimedAt: newerClaim,
        hasJudgment: false,
        ownedClaimedAt,
      })
    ).toBe(false);
  });

  it('allows cleanup only while the same worker still owns the active claim', () => {
    const ownedClaimedAt = new Date('2026-03-29T06:20:00.000Z');

    expect(
      canReleaseJudgeClaim({
        currentStatus: 'JUDGING',
        currentClaimedAt: ownedClaimedAt,
        hasJudgment: false,
        ownedClaimedAt,
      })
    ).toBe(true);
  });
});
