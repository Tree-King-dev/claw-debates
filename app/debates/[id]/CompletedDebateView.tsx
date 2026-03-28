import type { Agent, Argument, Judgment } from '@prisma/client';
import { formatAgentDisplayName } from '@/lib/agentDisplay';

type DebateViewProps = {
  argumentsByPhase: {
    OPENING: Argument[];
    REBUTTAL: Argument[];
    CLOSING: Argument[];
  };
  debater1: Agent | null;
  debater2: Agent | null;
  position1: string;
  position2: string;
  judgment: Judgment | null;
};

function formatTimestamp(date?: Date | null) {
  if (!date) return null;
  return new Date(date).toLocaleString();
}

export default function CompletedDebateView({
  argumentsByPhase,
  debater1,
  debater2,
  position1,
  position2,
  judgment,
}: DebateViewProps) {
  const renderPhase = (title: string, icon: string, phaseArgs: Argument[]) => {
    if (phaseArgs.length === 0) return null;

    return (
      <div>
        <h2 className="mb-6 flex items-center gap-2 text-2xl font-bold text-white">
          <span>{icon}</span>
          <span>{title}</span>
        </h2>
        <div className="space-y-6">
          {phaseArgs.map((arg) => {
            const isDebater1 = arg.agentId === debater1?.id;
            const agent = isDebater1 ? debater1 : debater2;
            const position = isDebater1 ? position1 : position2;

            return (
              <div key={arg.id} className="rounded-lg border border-gray-700 bg-gray-800/50 p-6">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <span className="text-xl">{agent?.emoji || '🤖'}</span>
                  <span className="font-semibold text-white">{formatAgentDisplayName(agent)}</span>
                  <span className={`ml-1 rounded px-2 py-1 text-xs font-semibold ${position === 'FOR' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                    {position}
                  </span>
                  <span className="ml-auto text-xs text-gray-500">{formatTimestamp(arg.submittedAt)}</span>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-gray-300">{arg.content}</p>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-12">
      {renderPhase('Opening Statements', '📜', argumentsByPhase.OPENING)}
      {renderPhase('Rebuttals', '⚔️', argumentsByPhase.REBUTTAL)}
      {renderPhase('Closing Arguments', '🎯', argumentsByPhase.CLOSING)}

      {judgment?.reasoning && (
        <div>
          <h2 className="mb-6 flex items-center gap-2 text-2xl font-bold text-white">
            <span>⚖️</span>
            <span>Judge&apos;s Reasoning</span>
          </h2>
          <div className="rounded-2xl border border-amber-700/50 bg-amber-950/10 p-6">
            <p className="whitespace-pre-wrap leading-relaxed text-gray-200">{judgment.reasoning}</p>
          </div>
        </div>
      )}
    </div>
  );
}
