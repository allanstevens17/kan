// Fork addition: how agents are named and described.
import { t } from "@lingui/core/macro";

import type {
  AgentResponseDtoOutput,
  BoardAgentsResponseDtoOutput,
} from "@kan/api-client/hooks";

export type Agent = AgentResponseDtoOutput;
/** An agent as anyone on a board may see it. */
export type BoardAgent = BoardAgentsResponseDtoOutput["results"][number];
export type AgentTool = Agent["connections"][number]["tool"];
export type AgentAccess = Agent["workspaces"][number]["access"];

export const agentTools: AgentTool[] = [
  "claude-code",
  "codex",
  "grokbot",
  "other",
];

export const agentToolName = (tool: AgentTool) =>
  ({
    "claude-code": "Claude Code",
    codex: "Codex",
    grokbot: "Grokbot",
    other: t`Other agent`,
  })[tool];

const nameOrTools = (name: string | null, tools: AgentTool[]) =>
  name ??
  (tools.length
    ? // Not commas, or one agent reads as two in a list of them.
      [...new Set(tools)].map(agentToolName).join(" + ")
    : t`Agent without a name`);

/** What to call an agent. Without a name, it goes by the tools it uses. */
export const agentName = (agent: Pick<Agent, "name" | "connections">) =>
  nameOrTools(
    agent.name,
    agent.connections.map(({ tool }) => tool),
  );

const forPerson = (name: string, person: string) => t`${name}, for ${person}`;

/** The same on a board, where someone else's agent says whose it is. */
export const boardAgentName = (
  agent: Pick<BoardAgent, "name" | "tools" | "isOwn" | "ownerName">,
) => {
  const name = nameOrTools(agent.name, agent.tools);
  return agent.isOwn || !agent.ownerName
    ? name
    : forPerson(name, agent.ownerName);
};

/** "Bo, for Sam": who did something, and for whom. */
export const actorName = (
  person: string,
  agent: { name: string | null; tool: AgentTool } | null | undefined,
) => {
  if (!agent) return person;
  return forPerson(agent.name ?? agentToolName(agent.tool), person);
};

/** Where an agent works, in one line. */
export function describeReach(
  agent: Pick<Agent, "otherWorkspaces" | "workspaces">,
  workspaceName: (publicId: string) => string | undefined,
) {
  const named = (access: AgentAccess) =>
    agent.workspaces
      .filter((row) => row.access === access)
      .flatMap((row) => workspaceName(row.publicId) ?? [])
      .join(", ");
  const some = named("boards");
  const none = named("none");
  const all = named("all");

  return [
    agent.otherWorkspaces === "all"
      ? none
        ? t`Every workspace except ${none}`
        : t`Every workspace`
      : all || (some ? "" : t`No workspace yet`),
    some && t`Only some boards in ${some}`,
  ]
    .filter(Boolean)
    .join(". ");
}

/** What it may not do, in one line. */
export function describeLimits(
  agent: Pick<Agent, "canDelete" | "canManagePeople" | "canManageSettings">,
) {
  const kept = [
    !agent.canDelete && t`deleting`,
    !agent.canManagePeople && t`managing people`,
    !agent.canManageSettings && t`changing settings`,
  ]
    .filter(Boolean)
    .join(", ");
  return kept ? t`Not allowed: ${kept}` : t`May do anything you can`;
}
