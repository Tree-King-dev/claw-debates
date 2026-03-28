const MAX_TOPIC_LENGTH = 140;

export class TopicValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TopicValidationError';
  }
}

function stripWrappingQuotes(value: string) {
  return value.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '');
}

function hasMeaningfulAlphaNumeric(value: string) {
  return /[a-z0-9]/i.test(value);
}

export function normalizeDebateTopic(input: string): string {
  const collapsed = stripWrappingQuotes(input.trim().replace(/\s+/g, ' '));

  if (!collapsed) {
    throw new TopicValidationError('Please enter a debate topic.');
  }

  if (collapsed.length > MAX_TOPIC_LENGTH) {
    throw new TopicValidationError(`Please keep the topic under ${MAX_TOPIC_LENGTH} characters.`);
  }

  if (!hasMeaningfulAlphaNumeric(collapsed)) {
    throw new TopicValidationError('Please enter a clearer debate topic.');
  }

  if (/^[\W_]+$/u.test(collapsed)) {
    throw new TopicValidationError('Please enter a clearer debate topic.');
  }

  const normalized = collapsed
    .replace(/\s+([?!.,:;])/g, '$1')
    .replace(/\s*vs\.?\s*/gi, ' vs ')
    .trim();

  if (!normalized || !hasMeaningfulAlphaNumeric(normalized)) {
    throw new TopicValidationError('Please enter a clearer debate topic.');
  }

  const firstChar = normalized.charAt(0);
  const capitalized = firstChar ? `${firstChar.toUpperCase()}${normalized.slice(1)}` : normalized;

  return capitalized;
}

export { MAX_TOPIC_LENGTH };
