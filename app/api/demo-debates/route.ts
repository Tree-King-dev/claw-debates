import { after, NextRequest, NextResponse } from 'next/server';
import { continueDemoDebate, DemoBusyError, launchDemoDebate } from '@/lib/demoDebate';
import { normalizeDebateTopic, TopicValidationError } from '@/lib/topicNormalization';

export const runtime = 'nodejs';

function getClientIp(request: NextRequest) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawTopic = typeof body?.topic === 'string' ? body.topic : '';
    const topic = normalizeDebateTopic(rawTopic);

    console.info('[demo-debate] launch request received', {
      topic,
      ip: getClientIp(request),
    });

    const { debate } = await launchDemoDebate({ topic, ip: getClientIp(request) });

    after(async () => {
      await continueDemoDebate(debate.id);
    });

    return NextResponse.json({
      debateId: debate.id,
      topic,
      status: 'ACTIVE',
    });
  } catch (error) {
    if (error instanceof TopicValidationError) {
      console.info('[demo-debate] validation failure', { message: error.message });
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof DemoBusyError) {
      console.info('[demo-debate] busy', { message: error.message });
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    console.error('[demo-debate] launch failure', error);
    return NextResponse.json({ error: 'Failed to launch demo debate.' }, { status: 500 });
  }
}
