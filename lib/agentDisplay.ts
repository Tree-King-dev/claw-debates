type AgentLike = {
  displayName?: string | null;
  agentId?: string | null;
};

export function formatAgentDisplayName(agent: AgentLike | null | undefined): string {
  if (agent?.displayName?.trim()) return agent.displayName.trim();
  if (agent?.agentId) return `AGENT ${agent.agentId.slice(0, 8)}`;
  return 'AGENT UNKNOWN';
}

export function formatAgentShortId(agentId?: string | null): string {
  if (!agentId) return 'UNKNOWN';
  return agentId.slice(0, 8);
}
