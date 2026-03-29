import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    argument: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}));

import { createArgument, hasArgumentForPhase } from '@/lib/db';

describe('argument uniqueness helpers', () => {
  beforeEach(() => {
    prismaMock.argument.upsert.mockReset();
    prismaMock.argument.findUnique.mockReset();
  });

  it('uses the canonical composite key for idempotent argument submission', async () => {
    prismaMock.argument.upsert.mockResolvedValue({ id: 'arg-1', content: 'Hello' });

    await createArgument({
      debateId: 'debate-1',
      agentId: 'agent-1',
      phase: 'OPENING',
      content: 'Hello',
    });

    expect(prismaMock.argument.upsert).toHaveBeenCalledWith({
      where: {
        debateId_agentId_phase: {
          debateId: 'debate-1',
          agentId: 'agent-1',
          phase: 'OPENING',
        },
      },
      update: {},
      create: {
        debateId: 'debate-1',
        agentId: 'agent-1',
        phase: 'OPENING',
        content: 'Hello',
      },
    });
  });

  it('checks existing arguments through the same composite key', async () => {
    prismaMock.argument.findUnique.mockResolvedValue({ id: 'arg-1' });

    await expect(hasArgumentForPhase('debate-1', 'agent-1', 'OPENING')).resolves.toBe(true);

    expect(prismaMock.argument.findUnique).toHaveBeenCalledWith({
      where: {
        debateId_agentId_phase: {
          debateId: 'debate-1',
          agentId: 'agent-1',
          phase: 'OPENING',
        },
      },
      select: { id: true },
    });
  });
});
