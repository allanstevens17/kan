import type { BoardAgent } from "~/utils/agents";
import AgentAvatar, { agentLabel } from "~/components/AgentAvatar";

/**
 * Fork addition. The agents this person may assign, plus those already on the
 * card, which anyone who can edit it may take off.
 */
export const getCardAgentOptions = (
  agents: BoardAgent[],
  selectedPublicIds: string[],
) =>
  agents.flatMap((agent) => {
    const selected = selectedPublicIds.includes(agent.publicId);
    if (!agent.canAssign && !selected) return [];
    return [
      {
        key: agent.publicId,
        value: agentLabel(agent),
        selected,
        agent,
        leftIcon: <AgentAvatar size="2xs" agent={agent} />,
        valueIcon: <AgentAvatar agent={agent} />,
      },
    ];
  });
