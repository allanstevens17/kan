// Fork addition: versions of the guides agents read. Rows are only ever added.
import { desc, eq } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { agentGuides } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

/** Whose guide it is: a workspace's or a person's. */
export type AgentGuideOwner = { workspaceId: number } | { userId: string };

const ownedBy = (owner: AgentGuideOwner) =>
  "workspaceId" in owner
    ? eq(agentGuides.workspaceId, owner.workspaceId)
    : eq(agentGuides.userId, owner.userId);

/** Newest first; the first one is the guide in use. */
export const getVersions = (
  db: dbClient,
  owner: AgentGuideOwner,
  limit: number,
) =>
  db.query.agentGuides.findMany({
    columns: { publicId: true, content: true, createdAt: true },
    with: { author: { columns: { name: true } } },
    where: ownedBy(owner),
    orderBy: [desc(agentGuides.id)],
    limit,
  });

export const getCurrent = async (db: dbClient, owner: AgentGuideOwner) =>
  (await getVersions(db, owner, 1))[0];

export const addVersion = async (
  db: dbClient,
  owner: AgentGuideOwner,
  input: { content: string; createdBy: string },
) => {
  await db
    .insert(agentGuides)
    .values({ publicId: generateUID(), ...owner, ...input });
};
