// Fork addition: the tabs of a board, and the pages some of them hold.
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";
import type { BoardTabKind, BoardTabType } from "@kan/db/schema";
import { currentAgent } from "@kan/db/agent-context";
import {
  boards,
  boardTabs,
  githubFiles,
  pageComments,
  pageVersions,
} from "@kan/db/schema";
import { withoutQuestions } from "@kan/shared/questions";
import { generateUID } from "@kan/shared/utils";

import type { GitHubFilePlace } from "./github.repo";
import type { DbTransaction, Slot } from "./position";
import { neighbours } from "./position";

/** Saving again within this time goes on with the same version. */
const SAME_VERSION_MS = 10 * 60_000;

/** The tabs Kan fills itself. They are always there. */
const VIEWS = ["board", "calendar"] as const;
/** The one in a For you area, stored as its board. */
const TASKS = "tasks";

/** One Kan fills is known by what it is, a page by its public ID. */
export type TabKey = string;

/** A board, or a For you area when it is someone's. */
export interface TabsOwner {
  id: number;
  forYouUserId: string | null;
}

interface Tab {
  publicId: TabKey;
  type: BoardTabKind;
  name: string | null;
  isPublic: boolean;
  isDefault: boolean;
  isNarrow: boolean;
}

export const isView = (key: TabKey) =>
  key === TASKS || (VIEWS as readonly string[]).includes(key);

/** How each of a board's own tabs is stored, by its key. */
const viewsOf = (board: TabsOwner) =>
  board.forYouUserId
    ? new Map([[TASKS, "board"]] as const)
    : new Map(VIEWS.map((type) => [type, type] as const));

const keyOf = (tab: { publicId: string; type: BoardTabType }): TabKey =>
  tab.type === "page" ? tab.publicId : tab.type;

/** With `file` read along: a page that shows one has no text of its own. */
const kindOf = (tab: {
  type: BoardTabType;
  file: { id: number } | null;
}): BoardTabKind => (tab.file ? "file" : tab.type);

const withFile = { file: { columns: { id: true } } } as const;

const active = (boardId: number) =>
  and(eq(boardTabs.boardId, boardId), isNull(boardTabs.deletedAt));

const inOrder = [asc(boardTabs.position), asc(boardTabs.id)];

export const getByBoard = async (
  db: dbClient,
  board: TabsOwner,
): Promise<Tab[]> => {
  const rows = await db.query.boardTabs.findMany({
    columns: {
      publicId: true,
      type: true,
      name: true,
      isPublic: true,
      isDefault: true,
      isNarrow: true,
    },
    with: withFile,
    where: active(board.id),
    orderBy: inOrder,
  });
  if (!rows.length)
    return [...viewsOf(board).keys()].map((type) => ({
      publicId: type,
      type,
      name: null,
      isPublic: false,
      isDefault: false,
      isNarrow: false,
    }));
  return rows.map(({ file, ...row }) =>
    board.forYouUserId && row.type === "board"
      ? { ...row, publicId: TASKS, type: TASKS }
      : { ...row, publicId: keyOf(row), type: kindOf({ ...row, file }) },
  );
};

/** What the boards of a workspace open on, for those that don't open on Board. */
export const getDefaults = (db: dbClient, workspaceId: number) =>
  db
    .select({ boardPublicId: boards.publicId, type: boardTabs.type })
    .from(boardTabs)
    .innerJoin(boards, eq(boards.id, boardTabs.boardId))
    .where(
      and(
        eq(boards.workspaceId, workspaceId),
        eq(boardTabs.isDefault, true),
        isNull(boardTabs.deletedAt),
      ),
    );

/** Locks the board's tabs, and gives those Kan fills their rows. */
const open = async (tx: DbTransaction, board: TabsOwner, createdBy: string) => {
  const boardId = board.id;
  await tx
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .for("no key update");
  const [any] = await tx
    .select({ id: boardTabs.id })
    .from(boardTabs)
    .where(eq(boardTabs.boardId, boardId))
    .limit(1);
  if (any) return;
  let position: string | null = null;
  await tx.insert(boardTabs).values(
    [...viewsOf(board).values()].map((type) => ({
      publicId: generateUID(),
      boardId,
      type,
      position: (position = generateKeyBetween(position, null)),
      createdBy,
    })),
  );
};

const positionAt = async (
  tx: DbTransaction,
  boardId: number,
  slot?: Slot,
  tabId?: number,
) =>
  generateKeyBetween(
    ...(await neighbours(
      tx,
      {
        table: boardTabs,
        id: boardTabs.id,
        position: boardTabs.position,
        where: active(boardId),
        parent: { table: boards, id: boards.id, value: boardId },
      },
      slot,
      tabId,
    )),
  );

const find = (tx: DbTransaction, board: TabsOwner, key: TabKey) => {
  const view = new Map<string, BoardTabType>(viewsOf(board)).get(key);
  return tx.query.boardTabs.findFirst({
    columns: { id: true, type: true, isNarrow: true, deletedAt: true },
    with: withFile,
    where: and(
      eq(boardTabs.boardId, board.id),
      view
        ? eq(boardTabs.type, view)
        : and(eq(boardTabs.type, "page"), eq(boardTabs.publicId, key)),
    ),
  });
};

/** Null when the board has no page to copy by that ID. */
export const createPage = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    name: string;
    content: string;
    /** A page to take the text from, and to put the new one next to. */
    copyOf?: TabKey;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.createdBy);
    const source = input.copyOf
      ? await find(tx, input.board, input.copyOf)
      : undefined;
    if (
      input.copyOf &&
      (source?.type !== "page" || source.file || source.deletedAt)
    )
      return null;
    const content = source
      ? // A question is asked in one place.
        withoutQuestions(await currentContent(tx, source.id))
      : input.content;
    const publicId = generateUID();
    const [tab] = await tx
      .insert(boardTabs)
      .values({
        publicId,
        boardId: input.board.id,
        type: "page",
        name: input.name,
        position: await positionAt(
          tx,
          input.board.id,
          source && { afterId: source.id },
        ),
        isNarrow: source?.isNarrow,
        createdBy: input.createdBy,
      })
      .returning({ id: boardTabs.id });
    if (!tab) throw new Error("Failed to create page");
    if (content)
      await tx.insert(pageVersions).values({
        publicId: generateUID(),
        tabId: tab.id,
        content,
        createdBy: input.createdBy,
      });
    return publicId;
  });

/** A page that shows a file on GitHub. Both have the same public ID. */
export const createFilePage = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    name: string;
    file: GitHubFilePlace;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    const { board, name, createdBy } = input;
    await open(tx, board, createdBy);
    const publicId = generateUID();
    const [tab] = await tx
      .insert(boardTabs)
      .values({
        publicId,
        boardId: board.id,
        type: "page",
        name,
        position: await positionAt(tx, board.id),
        createdBy,
      })
      .returning({ id: boardTabs.id });
    if (!tab) throw new Error("Failed to create page");
    await tx
      .insert(githubFiles)
      .values({ ...input.file, publicId, tabId: tab.id, createdBy });
    return publicId;
  });

/** Whether the tab shows a file on GitHub. */
export const isFile = async (db: dbClient, boardId: number, key: TabKey) =>
  !isView(key) &&
  !!(
    await db.query.boardTabs.findFirst({
      columns: { id: true },
      with: withFile,
      where: and(eq(boardTabs.boardId, boardId), eq(boardTabs.publicId, key)),
    })
  )?.file;

/** False when the board has no such tab, or nothing to put it next to. */
export const update = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    key: TabKey;
    name?: string;
    isPublic?: boolean;
    isDefault?: true;
    isNarrow?: boolean;
    place?: { index?: number; after?: TabKey; before?: TabKey };
    updatedBy: string;
  },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.updatedBy);
    const tab = await find(tx, input.board, input.key);
    if (!tab || tab.deletedAt) return "missing" as const;

    let position: string | undefined;
    if (input.place) {
      const { index, after, before } = input.place;
      const anchorKey = after ?? before;
      let slot: Slot = { index };
      if (anchorKey) {
        const anchor = await find(tx, input.board, anchorKey);
        if (!anchor || anchor.deletedAt || anchor.id === tab.id)
          return "no-anchor" as const;
        slot = after ? { afterId: anchor.id } : { beforeId: anchor.id };
      }
      position = await positionAt(tx, input.board.id, slot, tab.id);
    }

    if (input.isDefault)
      await tx
        .update(boardTabs)
        .set({ isDefault: false })
        .where(eq(boardTabs.boardId, input.board.id));
    await tx
      .update(boardTabs)
      .set({
        name: input.name,
        isPublic: input.isPublic,
        isDefault: input.isDefault,
        isNarrow: input.isNarrow,
        position,
      })
      .where(eq(boardTabs.id, tab.id));
    return "done" as const;
  });

/** Only pages can be removed. False when the board has no such page. */
export const remove = async (
  db: dbClient,
  input: { board: TabsOwner; key: TabKey; deletedBy: string },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.deletedBy);
    const tab = await find(tx, input.board, input.key);
    if (tab?.type !== "page" || tab.deletedAt) return false;
    await tx
      .update(boardTabs)
      .set({
        deletedAt: new Date(),
        deletedBy: input.deletedBy,
        isDefault: false,
      })
      .where(eq(boardTabs.id, tab.id));
    return true;
  });

/** Brings a removed tab back, at the end. */
export const restore = async (
  db: dbClient,
  input: { board: TabsOwner; key: TabKey; restoredBy: string },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.restoredBy);
    const tab = await find(tx, input.board, input.key);
    if (!tab) return false;
    if (tab.deletedAt)
      await tx
        .update(boardTabs)
        .set({
          deletedAt: null,
          deletedBy: null,
          // Whoever brings it back may not know that visitors could see it.
          isPublic: false,
          position: await positionAt(tx, input.board.id),
        })
        .where(eq(boardTabs.id, tab.id));
    return true;
  });

const newest = { orderBy: [desc(pageVersions.id)], limit: 1 };

export const getRemoved = async (db: dbClient, boardId: number) => {
  const rows = await db.query.boardTabs.findMany({
    columns: { publicId: true, type: true, name: true, deletedAt: true },
    with: {
      deletedBy: { columns: { name: true } },
      versions: { columns: { content: true }, ...newest },
      file: { columns: { id: true, repository: true, path: true } },
    },
    where: and(eq(boardTabs.boardId, boardId), isNotNull(boardTabs.deletedAt)),
    orderBy: [desc(boardTabs.deletedAt)],
  });
  return rows.map(({ deletedAt, deletedBy, versions, file, ...row }) => ({
    ...row,
    publicId: keyOf(row),
    type: kindOf({ ...row, file }),
    file: file && `${file.repository}/${file.path}`,
    content: versions[0]?.content ?? "",
    removedAt: deletedAt ?? new Date(),
    removedBy: deletedBy?.name ?? null,
  }));
};

/**
 * Deletes a removed page for good, with its history and comments. False when
 * the board has no such page, or still has it among its tabs.
 */
export const deleteRemoved = async (
  db: dbClient,
  input: { boardId: number; pagePublicId: string },
) => {
  const deleted = await db
    .delete(boardTabs)
    .where(
      and(
        eq(boardTabs.boardId, input.boardId),
        eq(boardTabs.publicId, input.pagePublicId),
        eq(boardTabs.type, "page"),
        isNotNull(boardTabs.deletedAt),
      ),
    )
    .returning({ id: boardTabs.id });
  return deleted.length > 0;
};

const versionColumns = { id: true, publicId: true, savedAt: true } as const;
const savedBy = {
  author: { columns: { name: true } },
  agentConnection: {
    columns: { tool: true },
    with: { agent: { columns: { name: true } } },
  },
} as const;

/** A page that is on its board and has its text there, with the newest version. */
export const getPage = async (db: dbClient, pagePublicId: string) => {
  const tab = await db.query.boardTabs.findFirst({
    columns: {
      id: true,
      publicId: true,
      name: true,
      isPublic: true,
      isNarrow: true,
    },
    with: {
      board: {
        columns: {
          id: true,
          publicId: true,
          name: true,
          workspaceId: true,
          type: true,
          forYouUserId: true,
          deletedAt: true,
        },
      },
      versions: {
        columns: { ...versionColumns, content: true },
        with: savedBy,
        ...newest,
      },
      ...withFile,
    },
    where: and(
      eq(boardTabs.publicId, pagePublicId),
      eq(boardTabs.type, "page"),
      isNull(boardTabs.deletedAt),
    ),
  });
  if (!tab || tab.file || tab.board.deletedAt) return null;
  const { versions, file: _file, ...page } = tab;
  return { ...page, version: versions[0] ?? null };
};

const activeComments = (tabId: number) =>
  and(eq(pageComments.tabId, tabId), isNull(pageComments.deletedAt));

export const countComments = async (db: dbClient, tabId: number) =>
  (
    await db
      .select({ count: count() })
      .from(pageComments)
      .where(activeComments(tabId))
  )[0]?.count ?? 0;

const commentFields = {
  columns: {
    id: true,
    publicId: true,
    comment: true,
    createdBy: true,
    createdAt: true,
    updatedAt: true,
  },
  with: {
    // Without the email, which a workspace can keep from its members.
    author: { columns: { id: true, name: true, image: true } },
    agentConnection: {
      columns: { tool: true },
      with: { agent: { columns: { name: true, image: true } } },
    },
  },
} as const;

/** Oldest first. */
export const getComments = (db: dbClient, tabId: number) =>
  db.query.pageComments.findMany({
    ...commentFields,
    where: activeComments(tabId),
    orderBy: [asc(pageComments.id)],
  });

export const getComment = (
  db: dbClient,
  tabId: number,
  commentPublicId: string,
) =>
  db.query.pageComments.findFirst({
    ...commentFields,
    where: and(
      activeComments(tabId),
      eq(pageComments.publicId, commentPublicId),
    ),
  });

export const addComment = async (
  db: dbClient,
  input: { tabId: number; comment: string; createdBy: string },
) => {
  const publicId = generateUID();
  await db.insert(pageComments).values({ ...input, publicId });
  return publicId;
};

export const updateComment = (
  db: dbClient,
  input: { id: number; comment: string },
) =>
  db
    .update(pageComments)
    .set({ comment: input.comment, updatedAt: new Date() })
    .where(eq(pageComments.id, input.id));

export const removeComment = (
  db: dbClient,
  input: { id: number; deletedBy: string },
) =>
  db
    .update(pageComments)
    .set({ deletedAt: new Date(), deletedBy: input.deletedBy })
    .where(eq(pageComments.id, input.id));

export const getVersions = (db: dbClient, tabId: number, limit: number) =>
  db.query.pageVersions.findMany({
    columns: versionColumns,
    with: savedBy,
    where: eq(pageVersions.tabId, tabId),
    orderBy: [desc(pageVersions.id)],
    limit,
  });

export const getVersion = (
  db: dbClient,
  tabId: number,
  versionPublicId: string,
) =>
  db.query.pageVersions.findFirst({
    columns: { ...versionColumns, content: true },
    with: savedBy,
    where: and(
      eq(pageVersions.tabId, tabId),
      eq(pageVersions.publicId, versionPublicId),
    ),
  });

/**
 * Saves a page's text, unless it was written from another version than the
 * newest one. Saves that follow each other closely go on with one version, so
 * the history isn't full of half sentences. It gets a new public ID each time,
 * which is how a page open somewhere else can tell.
 */
export const saveVersion = async (
  db: dbClient,
  input: {
    tabId: number;
    content: string;
    /** The version the text was written from. Undefined to skip the check. */
    basedOn?: string | null;
    keepPrevious?: boolean;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    await tx
      .select({ id: boardTabs.id })
      .from(boardTabs)
      .where(eq(boardTabs.id, input.tabId))
      .for("no key update");
    const [latest] = await tx
      .select()
      .from(pageVersions)
      .where(eq(pageVersions.tabId, input.tabId))
      .orderBy(desc(pageVersions.id))
      .limit(1);

    if ((latest?.content ?? "") === input.content) return true;
    if (
      input.basedOn !== undefined &&
      input.basedOn !== (latest?.publicId ?? null)
    )
      return false;

    const now = new Date();
    const goesOn =
      latest &&
      !input.keepPrevious &&
      latest.createdBy === input.createdBy &&
      // An agent saves once it is done, not while it is writing.
      !latest.agentConnectionId &&
      !currentAgent() &&
      now.getTime() - latest.createdAt.getTime() < SAME_VERSION_MS &&
      // Clearing a page by accident mustn't take what was on it along.
      input.content.length * 2 > latest.content.length;

    if (goesOn)
      await tx
        .update(pageVersions)
        .set({
          publicId: generateUID(),
          content: input.content,
          savedAt: now,
        })
        .where(eq(pageVersions.id, latest.id));
    else
      await tx.insert(pageVersions).values({
        publicId: generateUID(),
        tabId: input.tabId,
        content: input.content,
        createdBy: input.createdBy,
        createdAt: now,
        savedAt: now,
      });
    return true;
  });

/**
 * The pages visitors of a public board may read, with their text. Files on
 * GitHub are never among them.
 */
export const getPublicPages = async (db: dbClient, boardPublicId: string) => {
  const rows = await db
    .select({
      publicId: boardTabs.publicId,
      name: boardTabs.name,
      isNarrow: boardTabs.isNarrow,
      tabId: boardTabs.id,
    })
    .from(boardTabs)
    .innerJoin(boards, eq(boards.id, boardTabs.boardId))
    .leftJoin(githubFiles, eq(githubFiles.tabId, boardTabs.id))
    .where(
      and(
        isNull(githubFiles.id),
        eq(boards.publicId, boardPublicId),
        eq(boards.visibility, "public"),
        isNull(boards.deletedAt),
        isNull(boardTabs.deletedAt),
        eq(boardTabs.type, "page"),
        eq(boardTabs.isPublic, true),
      ),
    )
    .orderBy(...inOrder);
  return Promise.all(
    rows.map(async ({ tabId, publicId, name, isNarrow }) => ({
      publicId,
      isNarrow,
      name: name ?? "",
      content: withoutQuestions(await currentContent(db, tabId)),
    })),
  );
};

const currentContent = async (db: Pick<dbClient, "query">, tabId: number) =>
  (
    await db.query.pageVersions.findFirst({
      columns: { content: true },
      where: eq(pageVersions.tabId, tabId),
      orderBy: newest.orderBy,
    })
  )?.content ?? "";

/** Everything needed to give another board the same tabs. */
export const getForCopy = async (db: dbClient, boardId: number) => {
  const rows = await db.query.boardTabs.findMany({
    columns: {
      id: true,
      type: true,
      name: true,
      position: true,
      isDefault: true,
      isNarrow: true,
    },
    with: {
      file: {
        columns: {
          connectionId: true,
          repositoryId: true,
          repository: true,
          branch: true,
          path: true,
        },
      },
    },
    where: active(boardId),
    orderBy: inOrder,
  });
  return Promise.all(
    rows.map(async ({ id, ...row }) => ({
      ...row,
      content: row.type === "page" ? await currentContent(db, id) : "",
    })),
  );
};

export type CopiedTab = Awaited<ReturnType<typeof getForCopy>>[number];

export const addCopies = async (
  tx: DbTransaction,
  boardId: number,
  tabs: CopiedTab[],
  createdBy: string,
) => {
  for (const { content, file, ...tab } of tabs) {
    const publicId = generateUID();
    const [row] = await tx
      .insert(boardTabs)
      .values({
        ...tab,
        publicId,
        boardId,
        createdBy,
      })
      .returning({ id: boardTabs.id });
    if (row && file)
      await tx
        .insert(githubFiles)
        .values({ ...file, publicId, tabId: row.id, createdBy });
    if (row && content)
      await tx.insert(pageVersions).values({
        publicId: generateUID(),
        tabId: row.id,
        content,
        createdBy,
      });
  }
};
