import { NextResponse } from 'next/server';
import { generateTopicSuggestions } from '@/lib/topicSuggestions';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const existing: string[] = Array.isArray(body?.existing)
      ? body.existing.filter((item: unknown): item is string => typeof item === 'string').slice(0, 10)
      : [];

    const topics = await generateTopicSuggestions(existing);
    return NextResponse.json({ topics });
  } catch (error) {
    console.error('Generate topic error:', error);
    return NextResponse.json({ error: 'Failed to generate topics' }, { status: 500 });
  }
}
