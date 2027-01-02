// Fork addition: what agents write on a page for other agents.
import { and, desc, eq, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { boardTabs, pageAgentNotes } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

const fields = {
  columns: {
    id: true,
    publicId: true,
    agentId: true,
    content: true,
    createdAt: true,
  },
  with: {
    // Without the email, which a workspace can keep from its members.
    author: { columns: { name: true } },
    agentConnection: {
      columns: { tool: true },
      with: { agent: { columns: { name: true } } },
    },
  },
} as const;

const onPage = (tabId: number) =>
  and(eq(pageAgentNotes.tabId, tabId), isNull(pageAgentNotes.deletedAt));

/** Newest first. */
export const getByTabId = (db: dbClient, tabId: number) =>
  db.query.pageAgentNotes.findMany({
    ...fields,
    where: onPage(tabId),
    orderBy: [desc(pageAgentNotes.id)],
  });

/** One that is still on this page. */
export const getOnPage = (
  db: dbClient,
  input: { tabId: number; publicId: string },
) =>
  db.query.pageAgentNotes.findFirst({
    ...fields,
    where: and(
      onPage(input.tabId),
      eq(pageAgentNotes.publicId, input.publicId),
    ),
  });

/**
 * Puts an agent's note in the place of its last one. Null if that isn't the one
 * this was written from.
 */
export const save = async (
  db: dbClient,
  input: {
    tabId: number;
    agentId: number;
    agentConnectionId: number;
    content: string;
    basedOn: string | null;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    const { basedOn, ...note } = input;
    // One at a time, or two sessions of an agent could both find no note yet.
    await tx
      .select({ id: boardTabs.id })
      .from(boardTabs)
      .where(eq(boardTabs.id, input.tabId))
      .for("no key update");
    const [last] = await tx
      .select({ id: pageAgentNotes.id, publicId: pageAgentNotes.publicId })
      .from(pageAgentNotes)
      .where(
        and(onPage(input.tabId), eq(pageAgentNotes.agentId, input.agentId)),
      );
    if ((last?.publicId ?? null) !== basedOn) return null;
    if (last)
      await tx
        .update(pageAgentNotes)
        .set({ deletedAt: new Date(), deletedBy: input.createdBy })
        .where(eq(pageAgentNotes.id, last.id));
    const publicId = generateUID();
    await tx.insert(pageAgentNotes).values({ ...note, publicId });
    return publicId;
  });

/** False if it was gone already. */
export const remove = async (
  db: dbClient,
  input: { id: number; deletedBy: string },
) => {
  const removed = await db
    .update(pageAgentNotes)
    .set({ deletedAt: new Date(), deletedBy: input.deletedBy })
    .where(
      and(eq(pageAgentNotes.id, input.id), isNull(pageAgentNotes.deletedAt)),
    )
    .returning({ id: pageAgentNotes.id });
  return removed.length > 0;
};
