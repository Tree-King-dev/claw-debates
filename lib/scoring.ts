export type ScoreSet = {
  clarity: number;
  logic: number;
  evidence: number;
  rebuttal: number;
  persuasion: number;
};

export type JudgmentLike = {
  clarity1: number;
  logic1: number;
  evidence1: number;
  rebuttal1: number;
  persuasion1: number;
  clarity2: number;
  logic2: number;
  evidence2: number;
  rebuttal2: number;
  persuasion2: number;
};

export function calculateRawScore(scores: ScoreSet): number {
  return scores.clarity + scores.logic + scores.evidence + scores.rebuttal + scores.persuasion;
}

export function calculateRawScoresFromJudgment(judgment: JudgmentLike) {
  return {
    debater1: calculateRawScore({
      clarity: judgment.clarity1,
      logic: judgment.logic1,
      evidence: judgment.evidence1,
      rebuttal: judgment.rebuttal1,
      persuasion: judgment.persuasion1,
    }),
    debater2: calculateRawScore({
      clarity: judgment.clarity2,
      logic: judgment.logic2,
      evidence: judgment.evidence2,
      rebuttal: judgment.rebuttal2,
      persuasion: judgment.persuasion2,
    }),
  };
}

export function determineWinnerIdByRawScore(params: {
  debater1Id: string | null;
  debater2Id: string | null;
  debater1Score: number;
  debater2Score: number;
  tieMargin?: number;
}): string | null {
  const { debater1Id, debater2Id, debater1Score, debater2Score, tieMargin = 1 } = params;
  const diff = debater1Score - debater2Score;

  if (Math.abs(diff) <= tieMargin) return null;
  if (diff > 0) return debater1Id;
  return debater2Id;
}
