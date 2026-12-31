import type { AgentTool } from "./schema/agents";

/**
 * Fork addition. Which agent, if any, is making the current request.
 *
 * An agent acts for its owner, so every query and check sees the owner's user
 * id. What narrows it is this: the permission checks and listings ask here
 * whether that user is present in person or through an agent.
 *
 * Kept free of Node imports because the schema uses it and the browser loads
 * parts of the schema. The API registers how to read the current request.
 */
export type AgentWorkspaceAccess = "all" | "boards" | "none";

export interface CurrentAgent {
  /** Whose agent it is, and so who it acts as. */
  userId: string;
  agentId: number;
  connectionId: number;
  name: string | null;
  tool: AgentTool;
  /** What applies to a workspace that has no entry of its own. */
  otherWorkspaces: "all" | "none";
  workspaces: ReadonlyMap<number, AgentWorkspaceAccess>;
  /** The boards it may open where a workspace's access is "boards". */
  boardIds: ReadonlySet<number>;
  canDelete: boolean;
  canManagePeople: boolean;
  canManageSettings: boolean;
}

let read: () => CurrentAgent | undefined = () => undefined;

export const setAgentReader = (reader: typeof read) => {
  read = reader;
};

export const currentAgent = () => read();

/** The current agent if it acts as this user. Checks on others are not its. */
export const agentActingAs = (userId: string) => {
  const agent = read();
  return agent?.userId === userId ? agent : undefined;
};

export const agentWorkspaceAccess = (
  agent: CurrentAgent,
  workspaceId: number,
): AgentWorkspaceAccess =>
  agent.workspaces.get(workspaceId) ?? agent.otherWorkspaces;

/** Set when it may only open some of a workspace's boards. */
export const agentBoardIds = (userId: string, workspaceId: number) => {
  const agent = agentActingAs(userId);
  if (!agent) return undefined;
  const access = agentWorkspaceAccess(agent, workspaceId);
  if (access === "all") return undefined;
  return access === "boards" ? [...agent.boardIds] : [];
};
