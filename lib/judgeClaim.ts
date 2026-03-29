export function sameClaimTimestamp(a: Date | null | undefined, b: Date | null | undefined) {
  if (!a || !b) return false;
  return a.getTime() === b.getTime();
}

export function canReleaseJudgeClaim(params: {
  currentStatus: string | null | undefined;
  currentClaimedAt: Date | null | undefined;
  hasJudgment: boolean;
  ownedClaimedAt: Date | null | undefined;
}) {
  return (
    params.currentStatus === 'JUDGING' &&
    !params.hasJudgment &&
    sameClaimTimestamp(params.currentClaimedAt, params.ownedClaimedAt)
  );
}
