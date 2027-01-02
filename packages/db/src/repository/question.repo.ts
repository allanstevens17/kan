// Fork addition: questions on a page, for people to answer.
import type { SQL } from "drizzle-orm";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import {
  agentConnections,
  boards,
  boardTabs,
  pageQuestionEvents,
  pageQuestionPeople,
  pageQuestions,
} from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

type Tx = Parameters<Parameters<dbClient["transaction"]>[0]>[0];
type NewEvent = Omit<
  typeof pageQuestionEvents.$inferInsert,
  "id" | "publicId" | "createdAt" | "agentConnectionId"
>;
type Fields = Partial<
  Omit<
    typeof pageQuestions.$inferInsert,
    "id" | "publicId" | "tabId" | "createdBy" | "agentConnectionId"
  >
>;

// Without the email, which a workspace can keep from its members.
const person = { columns: { id: true, name: true, image: true } } as const;
const connection = {
  columns: { tool: true },
  with: { agent: { columns: { id: true, name: true, image: true } } },
} as const;

const whole = {
  with: {
    author: person,
    agentConnection: connection,
    people: { with: { user: person } },
    events: {
      with: { author: person, agentConnection: connection },
      orderBy: asc(pageQuestionEvents.id),
    },
    tab: {
      columns: { id: true, publicId: true, name: true, deletedAt: true },
      with: {
        board: {
          columns: {
            id: true,
            publicId: true,
            name: true,
            type: true,
            workspaceId: true,
            isPagesArea: true,
            deletedAt: true,
          },
        },
      },
    },
  },
} as const;

/** With whoever may answer, all that happened to it, and where it stands. */
export const getByPublicId = (db: Pick<dbClient, "query">, publicId: string) =>
  db.query.pageQuestions.findFirst({
    ...whole,
    where: eq(pageQuestions.publicId, publicId),
  });

export type StoredQuestion = NonNullable<
  Awaited<ReturnType<typeof getByPublicId>>
>;

export const getByTabId = (db: dbClient, tabId: number) =>
  db.query.pageQuestions.findMany({
    ...whole,
    where: eq(pageQuestions.tabId, tabId),
    orderBy: [asc(pageQuestions.id)],
  });

const getByIds = async (db: dbClient, ids: number[]) => {
  if (!ids.length) return [];
  const found = await db.query.pageQuestions.findMany({
    ...whole,
    where: inArray(pageQuestions.id, ids),
  });
  return ids.flatMap(
    (id) => found.find((question) => question.id === id) ?? [],
  );
};

const onItsPage = and(isNull(boardTabs.deletedAt), isNull(boards.deletedAt));

const idsWhere = (db: dbClient, where: SQL | undefined) =>
  db
    .select({ id: pageQuestions.id })
    .from(pageQuestions)
    .innerJoin(boardTabs, eq(boardTabs.id, pageQuestions.tabId))
    .innerJoin(boards, eq(boards.id, boardTabs.boardId))
    .where(and(onItsPage, where));

/**
 * What an agent, or a person without one, still has to do something with: not
 * answered yet, or answered and not taken in. Oldest first.
 */
export const getAskedBy = async (
  db: dbClient,
  asker: { agentId: number } | { userId: string },
) => {
  const isAsker =
    "agentId" in asker
      ? inArray(
          pageQuestions.agentConnectionId,
          db
            .select({ id: agentConnections.id })
            .from(agentConnections)
            .where(eq(agentConnections.agentId, asker.agentId)),
        )
      : and(
          eq(pageQuestions.createdBy, asker.userId),
          isNull(pageQuestions.agentConnectionId),
        );
  const rows = await idsWhere(
    db,
    and(
      isAsker,
      or(
        inArray(pageQuestions.status, ["open", "back"]),
        eq(pageQuestions.hasNews, true),
      ),
    ),
  ).orderBy(asc(pageQuestions.id));
  return getByIds(
    db,
    rows.map(({ id }) => id),
  );
};

/** How many questions of this agent this person has yet to answer. */
export const countOpen = async (
  db: dbClient,
  input: { agentId: number; userId: string; besidesId?: number },
) =>
  (
    await db
      .select({ count: count() })
      .from(pageQuestions)
      .innerJoin(
        pageQuestionPeople,
        eq(pageQuestionPeople.questionId, pageQuestions.id),
      )
      .innerJoin(
        agentConnections,
        eq(agentConnections.id, pageQuestions.agentConnectionId),
      )
      .innerJoin(boardTabs, eq(boardTabs.id, pageQuestions.tabId))
      .innerJoin(boards, eq(boards.id, boardTabs.boardId))
      .where(
        and(
          onItsPage,
          eq(agentConnections.agentId, input.agentId),
          eq(pageQuestionPeople.userId, input.userId),
          eq(pageQuestions.status, "open"),
          input.besidesId === undefined
            ? undefined
            : ne(pageQuestions.id, input.besidesId),
        ),
      )
  )[0]?.count ?? 0;

/**
 * A workspace's answered questions. With `text`, those that have at least half
 * of its words, or all of it, best matches first.
 */
export const getDecisions = async (
  db: dbClient,
  input: {
    workspaceId: number;
    text?: string;
    limit: number;
    // Undefined for workspace admins; otherwise the boards they are on.
    memberBoardIds?: number[];
    // Set when an agent may only open these boards.
    agentBoardIds?: number[];
  },
) => {
  const text = input.text?.trim();
  const base = and(
    eq(boards.workspaceId, input.workspaceId),
    eq(pageQuestions.status, "answered"),
    input.memberBoardIds
      ? or(
          eq(boards.type, "template"),
          inArray(boards.id, input.memberBoardIds),
        )
      : undefined,
    input.agentBoardIds ? inArray(boards.id, input.agentBoardIds) : undefined,
  );
  if (!text) {
    const rows = await idsWhere(db, base)
      .orderBy(desc(pageQuestions.updatedAt), desc(pageQuestions.id))
      .limit(input.limit);
    return getByIds(
      db,
      rows.map(({ id }) => id),
    );
  }

  const said = sql`coalesce((select string_agg(e."text" || ' ' || coalesce(e."data"->'answer'->>'choices', '') || ' ' || coalesce(e."data"->'answer'->>'value', '') || ' ' || coalesce(jsonb_path_query_array(e."data", '$.answer.attachments[*].name')::text, ''), ' ') from "page_question_event" e where e."questionId" = ${pageQuestions.id} and e."type" in ('answered', 'decided')), '')`;
  const words = sql`${pageQuestions.title} || ' ' || ${pageQuestions.reason} || ' ' || ${said}`;
  const wanted = sql`tsvector_to_array(to_tsvector('english', ${text}))`;
  const share = sql<number>`(
    select count(*)::float / greatest(1, cardinality(${wanted}))
    from unnest(${wanted}) as word
    where word = any(tsvector_to_array(to_tsvector('english', ${words})))
  )`;
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await idsWhere(
    db,
    and(base, or(sql`${share} >= 0.5`, sql`${words} ilike ${like}`)),
  )
    .orderBy(desc(share), desc(pageQuestions.updatedAt), desc(pageQuestions.id))
    .limit(input.limit);
  return getByIds(
    db,
    rows.map(({ id }) => id),
  );
};

/** Of these, the ones nobody has settled yet. */
export const getUnsettled = (
  db: dbClient,
  tabId: number,
  publicIds: string[],
) =>
  db.query.pageQuestions.findMany({
    columns: { publicId: true, title: true },
    where: and(
      eq(pageQuestions.tabId, tabId),
      inArray(pageQuestions.publicId, publicIds),
      inArray(pageQuestions.status, ["open", "back"]),
    ),
  });

/** Takes one off the board again that couldn't be put on its page. */
export const discard = (db: dbClient, publicId: string) =>
  db.delete(pageQuestions).where(eq(pageQuestions.publicId, publicId));

export const create = (
  db: dbClient,
  input: {
    question: Omit<typeof pageQuestions.$inferInsert, "id" | "publicId">;
    userIds: string[];
  },
) =>
  db.transaction(async (tx) => {
    const publicId = generateUID();
    const [question] = await tx
      .insert(pageQuestions)
      .values({ ...input.question, publicId })
      .returning({ id: pageQuestions.id });
    if (!question) throw new Error("Failed to create question");
    await setPeople(tx, question.id, input.userIds);
    await addEvent(tx, {
      questionId: question.id,
      type: "asked",
      revision: 1,
      createdBy: input.question.createdBy,
    });
    return publicId;
  });

const setPeople = async (tx: Tx, questionId: number, userIds: string[]) => {
  await tx
    .delete(pageQuestionPeople)
    .where(eq(pageQuestionPeople.questionId, questionId));
  await tx
    .insert(pageQuestionPeople)
    .values([...new Set(userIds)].map((userId) => ({ questionId, userId })));
};

const addEvent = (tx: Tx, event: NewEvent) =>
  tx.insert(pageQuestionEvents).values({ ...event, publicId: generateUID() });

export interface QuestionChange {
  fields?: Fields;
  /** Instead of whoever could answer before. */
  userIds?: string[];
  /** Hands over one person's place to others. */
  passOn?: { from: string; to: string[] };
  later?: { userId: string; until: string | null };
  /** Shows it again to those who put it away. */
  clearLater?: boolean;
  event?: Omit<NewEvent, "questionId" | "revision">;
}

/**
 * Changes a question, one change at a time. `decide` sees it as it is right
 * then, and says what to change or throws.
 */
export const change = (
  db: dbClient,
  publicId: string,
  decide: (question: StoredQuestion) => QuestionChange,
) =>
  db.transaction(async (tx) => {
    await tx
      .select({ id: pageQuestions.id })
      .from(pageQuestions)
      .where(eq(pageQuestions.publicId, publicId))
      .for("update");
    const question = await getByPublicId(tx, publicId);
    if (!question) return false;
    const { fields, userIds, passOn, later, clearLater, event } =
      decide(question);
    const { id } = question;

    if (fields)
      await tx
        .update(pageQuestions)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(pageQuestions.id, id));
    if (userIds) await setPeople(tx, id, userIds);
    if (passOn) {
      await tx
        .delete(pageQuestionPeople)
        .where(
          and(
            eq(pageQuestionPeople.questionId, id),
            eq(pageQuestionPeople.userId, passOn.from),
          ),
        );
      await tx
        .insert(pageQuestionPeople)
        .values(passOn.to.map((userId) => ({ questionId: id, userId })))
        .onConflictDoNothing();
    }
    if (clearLater)
      await tx
        .update(pageQuestionPeople)
        .set({ laterUntil: null })
        .where(eq(pageQuestionPeople.questionId, id));
    if (later)
      await tx
        .update(pageQuestionPeople)
        .set({ laterUntil: later.until })
        .where(
          and(
            eq(pageQuestionPeople.questionId, id),
            eq(pageQuestionPeople.userId, later.userId),
          ),
        );
    if (event)
      await addEvent(tx, {
        ...event,
        questionId: id,
        revision: fields?.revision ?? question.revision,
      });
    return true;
  });
