type JudgmentMetadata = {
  judgeLabel?: string | null;
  judgeModel?: string | null;
  judgeSource?: string | null;
};

export function formatJudgeAttribution(judgment?: JudgmentMetadata | null): string {
  if (!judgment) return 'Pending automatic judgment';

  const label = judgment.judgeLabel?.trim();
  const model = judgment.judgeModel?.trim();
  const source = judgment.judgeSource?.trim();

  if (label && model) return `${label} • ${model}`;
  if (model && source) return `${model} • ${source}`;
  if (label) return label;
  if (model) return model;
  if (source) return source;
  return 'Automatic platform judge';
}
