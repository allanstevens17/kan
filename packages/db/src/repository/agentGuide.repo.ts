// Fork addition: versions of the guides agents read. Rows are only ever added.
import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import {
  agentGuides,
  boardLabels,
  boards,
  boardTabs,
  cardAttachments,
  cards,
  checklistItems,
  checklists,
  labels,
  lists,
  pageQuestions,
  workspaces,
} from "@kan/db/schema";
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

/** The workspaces these things are in, whatever each public ID belongs to. */
export const getWorkspacesHolding = async (
  db: dbClient,
  publicIds: string[],
) => {
  const columns = {
    id: workspaces.id,
    publicId: workspaces.publicId,
    name: workspaces.name,
    slug: workspaces.slug,
  };
  const inWorkspace = eq(boards.workspaceId, workspaces.id);
  const inBoard = eq(lists.boardId, boards.id);
  const inList = eq(cards.listId, lists.id);
  const holds = (publicId: Parameters<typeof inArray>[0]) =>
    and(inArray(publicId, publicIds), isNull(workspaces.deletedAt));

  const found = await Promise.all([
    db.select(columns).from(workspaces).where(holds(workspaces.publicId)),
    db
      .select(columns)
      .from(boardLabels)
      .innerJoin(workspaces, eq(boardLabels.workspaceId, workspaces.id))
      .where(holds(boardLabels.publicId)),
    db
      .select(columns)
      .from(boards)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(boards.publicId)),
    db
      .select(columns)
      .from(boardTabs)
      .innerJoin(boards, eq(boardTabs.boardId, boards.id))
      .innerJoin(workspaces, inWorkspace)
      .where(holds(boardTabs.publicId)),
    db
      .select(columns)
      .from(pageQuestions)
      .innerJoin(boardTabs, eq(pageQuestions.tabId, boardTabs.id))
      .innerJoin(boards, eq(boardTabs.boardId, boards.id))
      .innerJoin(workspaces, inWorkspace)
      .where(holds(pageQuestions.publicId)),
    db
      .select(columns)
      .from(labels)
      .innerJoin(boards, eq(labels.boardId, boards.id))
      .innerJoin(workspaces, inWorkspace)
      .where(holds(labels.publicId)),
    db
      .select(columns)
      .from(lists)
      .innerJoin(boards, inBoard)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(lists.publicId)),
    db
      .select(columns)
      .from(cards)
      .innerJoin(lists, inList)
      .innerJoin(boards, inBoard)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(cards.publicId)),
    db
      .select(columns)
      .from(cardAttachments)
      .innerJoin(cards, eq(cardAttachments.cardId, cards.id))
      .innerJoin(lists, inList)
      .innerJoin(boards, inBoard)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(cardAttachments.publicId)),
    db
      .select(columns)
      .from(checklists)
      .innerJoin(cards, eq(checklists.cardId, cards.id))
      .innerJoin(lists, inList)
      .innerJoin(boards, inBoard)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(checklists.publicId)),
    db
      .select(columns)
      .from(checklistItems)
      .innerJoin(checklists, eq(checklistItems.checklistId, checklists.id))
      .innerJoin(cards, eq(checklists.cardId, cards.id))
      .innerJoin(lists, inList)
      .innerJoin(boards, inBoard)
      .innerJoin(workspaces, inWorkspace)
      .where(holds(checklistItems.publicId)),
  ]);

  return [...new Map(found.flat().map((row) => [row.id, row])).values()];
};
