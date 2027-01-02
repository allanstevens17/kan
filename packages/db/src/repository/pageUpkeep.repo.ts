// Fork addition: how often agents bring pages up to date.
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { UpkeepTimes } from "@kan/shared/upkeep";
import { agents, boardTabs, pageUpkeeps } from "@kan/db/schema";
import { nextDue } from "@kan/shared/upkeep";

const active = isNull(pageUpkeeps.deletedAt);

export const getByTabId = (db: dbClient, tabId: number) =>
  db.query.pageUpkeeps.findFirst({
    with: {
      agent: { columns: { name: true, deletedAt: true } },
      // Without the email, which a workspace can keep from its members.
      author: { columns: { name: true } },
    },
    where: and(eq(pageUpkeeps.tabId, tabId), active),
  });

/** What an agent keeps up, and on which page. */
export const getByAgentId = (db: dbClient, agentId: number) =>
  db.query.pageUpkeeps.findMany({
    with: { tab: { columns: { publicId: true } } },
    where: and(eq(pageUpkeeps.agentId, agentId), active),
    orderBy: [asc(pageUpkeeps.id)],
  });

/** The same agent still at it, at the same times. */
const goesOn = (
  last: UpkeepTimes & { agentId: number; doneAt: Date },
  next: UpkeepTimes & { agentId: number },
) =>
  (["agentId", "every", "day", "time", "timeZone"] as const).every(
    (part) => last[part] === next[part],
  ) && !!nextDue(last, last.doneAt);

/** False if the page is another agent's to keep up. */
export const save = async (
  db: dbClient,
  input: UpkeepTimes & {
    tabId: number;
    agentId: number;
    job: string;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    // One at a time, or two agents could both find nobody on it.
    await tx
      .select({ id: boardTabs.id })
      .from(boardTabs)
      .where(eq(boardTabs.id, input.tabId))
      .for("no key update");
    const [last] = await tx
      .select({
        upkeep: pageUpkeeps,
        isGone: isNotNull(agents.deletedAt),
      })
      .from(pageUpkeeps)
      .innerJoin(agents, eq(agents.id, pageUpkeeps.agentId))
      .where(and(eq(pageUpkeeps.tabId, input.tabId), active));
    if (last && last.upkeep.agentId !== input.agentId && !last.isGone)
      return false;
    if (last)
      await tx
        .update(pageUpkeeps)
        .set({
          ...input,
          // Never late for a time it didn't agree to.
          ...(!goesOn(last.upkeep, input) && { doneAt: new Date() }),
        })
        .where(eq(pageUpkeeps.id, last.upkeep.id));
    else await tx.insert(pageUpkeeps).values({ ...input, doneAt: new Date() });
    return true;
  });

/** Whether it was this agent's to do. */
export const markDone = async (
  db: dbClient,
  input: { tabId: number; agentId: number },
) => {
  const done = await db
    .update(pageUpkeeps)
    .set({ doneAt: new Date() })
    .where(
      and(
        eq(pageUpkeeps.tabId, input.tabId),
        eq(pageUpkeeps.agentId, input.agentId),
        active,
      ),
    )
    .returning({ id: pageUpkeeps.id });
  return done.length > 0;
};

export const remove = (
  db: dbClient,
  input: { tabId: number; deletedBy: string },
) =>
  db
    .update(pageUpkeeps)
    .set({ deletedAt: new Date(), deletedBy: input.deletedBy })
    .where(and(eq(pageUpkeeps.tabId, input.tabId), active));
