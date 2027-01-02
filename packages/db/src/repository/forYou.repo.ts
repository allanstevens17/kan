// Fork addition: someone's own place in a workspace, and what waits for them.
import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import {
  boards,
  boardTabs,
  cards,
  cardToWorkspaceMembers,
  checklistItems,
  checklists,
  lists,
  pageQuestionPeople,
  pageQuestions,
  pageVersions,
  users,
  workspaceMembers,
  workspaces,
} from "@kan/db/schema";
import { questionIdsIn } from "@kan/shared/questions";
import { generateUID } from "@kan/shared/utils";

import * as boardMemberRepo from "./boardMember.repo";

/** Only read where there is no translation, such as by agents and in emails. */
const areaName = (person: { name: string | null }) =>
  person.name ? `For you (${person.name.slice(0, 200)})` : "For you";

const findArea = (db: dbClient, workspaceId: number, userId: string) =>
  db.query.boards.findFirst({
    columns: { id: true, publicId: true, name: true },
    where: and(
      eq(boards.workspaceId, workspaceId),
      eq(boards.forYouUserId, userId),
    ),
  });

/**
 * The person's area, made the first time anyone opens it. They are on it like
 * on any other board, which is what lets them in, and nobody else can be added.
 */
export const openArea = async (
  db: dbClient,
  workspaceId: number,
  person: { id: string; name: string | null },
) => {
  const name = areaName(person);
  let area = await findArea(db, workspaceId, person.id);
  if (!area) {
    const uid = generateUID();
    // Two tabs can open it for the first time together.
    await db
      .insert(boards)
      .values({
        publicId: uid,
        slug: `for-you-${uid.toLowerCase()}`,
        name,
        workspaceId,
        createdBy: person.id,
        forYouUserId: person.id,
      })
      .onConflictDoNothing();
    area = await findArea(db, workspaceId, person.id);
  }
  if (!area) throw new Error("Failed to open a For you area");
  // Again each time, as leaving a workspace takes someone off all its boards.
  await boardMemberRepo.addCreatorAsAdmin(db, {
    boardId: area.id,
    workspaceId,
    userId: person.id,
  });
  if (area.name !== name)
    await db.update(boards).set({ name }).where(eq(boards.id, area.id));
  return { id: area.id, publicId: area.publicId };
};

/** Whose area it is, as they are in its workspace. Undefined once they left. */
export const getOwner = async (
  db: dbClient,
  board: { workspaceId: number; forYouUserId: string },
) => {
  const [owner] = await db
    .select({
      userId: users.id,
      memberPublicId: workspaceMembers.publicId,
      name: users.name,
      email: users.email,
      image: users.image,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, board.workspaceId),
        eq(workspaceMembers.userId, board.forYouUserId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
      ),
    )
    .limit(1);
  return owner;
};

/** Everyone in a workspace who can have one, with the area of those who do. */
export const getPeople = (db: dbClient, workspaceId: number) =>
  db
    .select({
      userId: users.id,
      memberPublicId: workspaceMembers.publicId,
      name: users.name,
      email: users.email,
      image: users.image,
      boardId: boards.id,
      boardPublicId: boards.publicId,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(
      boards,
      and(
        eq(boards.workspaceId, workspaceMembers.workspaceId),
        eq(boards.forYouUserId, users.id),
      ),
    )
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
      ),
    )
    .orderBy(asc(sql`lower(${users.name})`), asc(workspaceMembers.id));

const boardColumns = {
  id: boards.id,
  publicId: boards.publicId,
  name: boards.name,
  type: boards.type,
  workspaceId: boards.workspaceId,
};

/**
 * What has someone's name on it and isn't done: cards, and steps on cards. In
 * one workspace, or in all they are in. Not every board may be open to them.
 */
export const getTasks = async (
  db: dbClient,
  input: { userId: string; workspaceId?: number },
) => {
  const memberships = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.userId, input.userId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
        input.workspaceId === undefined
          ? undefined
          : eq(workspaceMembers.workspaceId, input.workspaceId),
      ),
    );
  const memberIds = memberships.map(({ id }) => id);
  if (!memberIds.length) return [];

  // On their own, so the few cards are found by ID below.
  const [assigned, steps] = await Promise.all([
    db
      .select({ cardId: cardToWorkspaceMembers.cardId })
      .from(cardToWorkspaceMembers)
      .where(inArray(cardToWorkspaceMembers.workspaceMemberId, memberIds)),
    db
      .select({
        cardId: checklists.cardId,
        publicId: checklistItems.publicId,
        title: checklistItems.title,
        dueDate: checklistItems.dueDate,
        createdAt: checklistItems.createdAt,
      })
      .from(checklistItems)
      .innerJoin(checklists, eq(checklists.id, checklistItems.checklistId))
      .where(
        and(
          inArray(checklistItems.workspaceMemberId, memberIds),
          eq(checklistItems.completed, false),
          isNull(checklistItems.deletedAt),
          isNull(checklists.deletedAt),
        ),
      )
      .orderBy(
        asc(checklists.position),
        asc(checklists.id),
        asc(checklistItems.position),
        asc(checklistItems.id),
      ),
  ]);
  const assignedIds = new Set(assigned.map(({ cardId }) => cardId));
  const cardIds = [
    ...new Set([...assignedIds, ...steps.map(({ cardId }) => cardId)]),
  ];
  if (!cardIds.length) return [];

  const found = await db
    .select({
      id: cards.id,
      publicId: cards.publicId,
      title: cards.title,
      cardNumber: cards.cardNumber,
      dueDate: cards.dueDate,
      createdAt: cards.createdAt,
      listName: lists.name,
      isTask: lists.showDone,
      board: boardColumns,
      workspace: {
        publicId: workspaces.publicId,
        cardPrefix: workspaces.cardPrefix,
      },
    })
    .from(cards)
    .innerJoin(lists, eq(lists.id, cards.listId))
    .innerJoin(boards, eq(boards.id, lists.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(
      and(
        inArray(cards.id, cardIds),
        isNull(cards.deletedAt),
        isNull(cards.archivedAt),
        isNull(cards.completedAt),
        isNull(lists.deletedAt),
        isNull(boards.deletedAt),
        eq(boards.type, "regular"),
        eq(boards.isArchived, false),
        isNull(workspaces.deletedAt),
      ),
    )
    .orderBy(desc(cards.id));

  return found.flatMap(({ id, listName, isTask, ...card }) => {
    const shared = {
      card: {
        publicId: card.publicId,
        title: card.title,
        cardNumber: card.cardNumber,
        listName,
      },
      board: card.board,
      workspace: card.workspace,
    };
    return [
      // A list without check circles holds information, so only steps count.
      ...(isTask && assignedIds.has(id)
        ? [
            {
              ...shared,
              type: "card" as const,
              publicId: card.publicId,
              title: card.title,
              dueDate: card.dueDate,
              createdAt: card.createdAt,
            },
          ]
        : []),
      ...steps
        .filter(({ cardId }) => cardId === id)
        .map(({ publicId, title, dueDate, createdAt }) => ({
          ...shared,
          type: "step" as const,
          publicId,
          title,
          // Without a day of its own, it is due when its card is.
          dueDate: dueDate ?? card.dueDate,
          createdAt,
        })),
    ];
  });
};

/**
 * The pages with questions someone hasn't answered or put away, longest waiting
 * first. A question taken off its page by hand no longer counts.
 */
export const getWaitingPages = async (
  db: dbClient,
  input: {
    userId: string;
    workspaceId?: number;
    /** The day it is for them, as yyyy-MM-dd. */
    today: string;
  },
) => {
  const rows = await db
    .select({ id: pageQuestions.id })
    .from(pageQuestionPeople)
    .innerJoin(
      pageQuestions,
      eq(pageQuestions.id, pageQuestionPeople.questionId),
    )
    .innerJoin(boardTabs, eq(boardTabs.id, pageQuestions.tabId))
    .innerJoin(boards, eq(boards.id, boardTabs.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(
      and(
        eq(pageQuestionPeople.userId, input.userId),
        or(
          isNull(pageQuestionPeople.laterUntil),
          lte(pageQuestionPeople.laterUntil, input.today),
        ),
        eq(pageQuestions.status, "open"),
        isNull(boardTabs.deletedAt),
        isNull(boards.deletedAt),
        eq(boards.isArchived, false),
        isNull(workspaces.deletedAt),
        input.workspaceId === undefined
          ? undefined
          : eq(boards.workspaceId, input.workspaceId),
      ),
    );
  if (!rows.length) return [];

  const person = { columns: { name: true, image: true } } as const;
  const questions = await db.query.pageQuestions.findMany({
    columns: { publicId: true, tabId: true, dueDate: true, createdAt: true },
    with: {
      author: person,
      agentConnection: { columns: { tool: true }, with: { agent: person } },
    },
    where: inArray(
      pageQuestions.id,
      rows.map(({ id }) => id),
    ),
    orderBy: [asc(pageQuestions.id)],
  });
  const tabs = await db.query.boardTabs.findMany({
    columns: { id: true, publicId: true, name: true },
    with: {
      board: {
        columns: {
          id: true,
          publicId: true,
          name: true,
          type: true,
          workspaceId: true,
          forYouUserId: true,
          isPagesArea: true,
        },
        with: { workspace: { columns: { publicId: true } } },
      },
      versions: {
        columns: { content: true },
        orderBy: [desc(pageVersions.id)],
        limit: 1,
      },
    },
    where: inArray(boardTabs.id, [
      ...new Set(questions.map(({ tabId }) => tabId)),
    ]),
  });

  return tabs
    .flatMap(({ versions, ...tab }) => {
      const onPage = questionIdsIn(versions[0]?.content ?? "");
      const waiting = questions.filter(
        ({ tabId, publicId }) => tabId === tab.id && onPage.includes(publicId),
      );
      const [oldest] = waiting;
      if (!oldest) return [];
      return [
        {
          publicId: tab.publicId,
          name: tab.name ?? "",
          board: tab.board,
          since: oldest.createdAt,
          questions: waiting.sort(
            (a, b) => onPage.indexOf(a.publicId) - onPage.indexOf(b.publicId),
          ),
        },
      ];
    })
    .sort((a, b) => a.since.getTime() - b.since.getTime());
};
