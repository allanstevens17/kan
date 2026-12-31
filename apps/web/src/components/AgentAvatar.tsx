import { t } from "@lingui/core/macro";
import { TbRobot } from "react-icons/tb";

import type { BoardAgent } from "~/utils/agents";
import Avatar from "~/components/Avatar";
import { boardAgentName } from "~/utils/agents";
import { getAvatarUrl } from "~/utils/helpers";

const iconSizes = { "2xs": 11, xs: 14, sm: 16, md: 22, lg: 28 } as const;

/** Fork addition: an agent's photo, or a robot if it has none. */
export default function AgentAvatar({
  agent,
  size = "sm",
}: {
  agent: Pick<
    BoardAgent,
    "name" | "tools" | "isOwn" | "ownerName" | "image" | "status"
  >;
  size?: keyof typeof iconSizes;
}) {
  const name = boardAgentName(agent);
  return (
    <Avatar
      size={size}
      name={name}
      email=""
      imageUrl={agent.image ? getAvatarUrl(agent.image) : undefined}
      icon={<TbRobot size={iconSizes[size]} aria-hidden />}
      paused={agent.status !== "active"}
      title={agentLabel(agent)}
    />
  );
}

/** Its name, and why it won't pick a card up if it won't. */
export function agentLabel(
  agent: Pick<BoardAgent, "name" | "tools" | "isOwn" | "ownerName" | "status">,
) {
  const name = boardAgentName(agent);
  if (agent.status === "paused") return `${name} (${t`Paused`})`;
  if (agent.status === "gone") return `${name} (${t`No longer here`})`;
  return name;
}
