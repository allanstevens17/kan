import type { getByTabId } from "@kan/db/repository/pageAgentNote.repo";
import { agentActingAs } from "@kan/db/agent-context";

type Stored = Awaited<ReturnType<typeof getByTabId>>[number];

/** A note as whoever reads the page sees it. */
export const toAgentNote = (
  {
    publicId,
    content,
    createdAt,
    agentId,
    author,
    agentConnection: by,
  }: Stored,
  userId: string,
) => ({
  publicId,
  content,
  savedAt: createdAt.toISOString(),
  savedBy: author && {
    name: author.name,
    agent: by && { name: by.agent.name, tool: by.tool },
  },
  isYours: agentId !== null && agentId === agentActingAs(userId)?.agentId,
});
