// Fork addition.
import { currentAgent } from "@kan/db/agent-context";
import { hasPermission } from "@kan/server/utils/permissions";

import { db } from "./session.util.js";

/**
 * Whether they may show a file from GitHub to people who couldn't see it yet,
 * which a copy on another board does too. An agent may not, whoever it acts for.
 */
export const canShowGitHubFiles = async (userId: string, workspaceId: number) =>
  !currentAgent() &&
  (await hasPermission(db, userId, workspaceId, "workspace:manage"));
