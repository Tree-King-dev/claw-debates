import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

const FALLBACK_TOPIC_POOLS = [
  'Should governments regulate social media like public utilities?',
  'Is remote work ultimately better for companies than office work?',
  'Should AI-generated art be treated the same as human-made art?',
  'Is ambition more valuable than contentment?',
  'Should public transit be free in major cities?',
  'Is open-source AI safer for society than closed-source AI?',
  'Should space exploration take priority over solving problems on Earth?',
  'Do smartphones make people more connected or more isolated?',
  'Should billionaires exist in a fair society?',
  'Is college still worth it for most students?',
  'Should voting be mandatory in democracies?',
  'Do streaming services make culture better or worse?',
];

function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function generateWithAnthropic(existing: string[]) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const prompt = [
    'Generate exactly 3 fresh debate topics for a human-facing AI debate product.',
    'Requirements:',
    '- short and compelling',
    '- broad, interesting, and easy to understand',
    '- phrased as debate-worthy questions or tradeoffs',
    '- avoid repeating these existing suggestions:',
    ...existing.map((topic) => `  - ${topic}`),
    'Return JSON only in this shape: {"topics":["...","...","..."]}',
  ].join('\n');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-5',
      max_tokens: 220,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) return null;
  const payload = await response.json();
  const text = payload?.content
    ?.filter((block: { type?: string }) => block.type === 'text')
    ?.map((block: { text?: string }) => block.text ?? '')
    ?.join('')
    ?.trim();

  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    const topics = Array.isArray(parsed?.topics) ? parsed.topics.filter((item: unknown) => typeof item === 'string') : [];
    return topics.slice(0, 3);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const existing: string[] = Array.isArray(body?.existing)
      ? body.existing.filter((item: unknown): item is string => typeof item === 'string').slice(0, 10)
      : [];

    let topics = await generateWithAnthropic(existing);

    if (!topics || topics.length < 3) {
      const used = new Set(existing.map((topic) => topic.toLowerCase()));
      topics = shuffle(FALLBACK_TOPIC_POOLS)
        .filter((topic: string) => !used.has(topic.toLowerCase()))
        .slice(0, 3);
    }

    return NextResponse.json({ topics });
  } catch (error) {
    console.error('Generate topic error:', error);
    return NextResponse.json({ error: 'Failed to generate topics' }, { status: 500 });
  }
}
