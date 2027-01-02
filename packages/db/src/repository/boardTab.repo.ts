// Fork addition: the tabs of a board, and the pages some of them hold.
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
} from "drizzle-orm";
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
import { forCopy, forVisitors } from "@kan/shared/widgets";

import type { GitHubFilePlace } from "./github.repo";
import type { DbTransaction, Slot } from "./position";
import * as pageAttachmentRepo from "./pageAttachment.repo";
import { neighbours } from "./position";

/** Saving again within this time goes on with the same version. */
const SAME_VERSION_MS = 10 * 60_000;
/** Well under a day, so that each day of a daily page can be found again. */
const SAME_REFRESH_MS = 12 * 60 * 60 * 1000;

/** The tabs Kan fills itself. They are always there. */
const VIEWS = ["board", "calendar"] as const;
/** The one in a For you area, stored as its board. */
const TASKS = "tasks";

/** One Kan fills is known by what it is, a page by its public ID. */
export type TabKey = string;

/** A board, a For you area when it is someone's, or a workspace's Pages area. */
export interface TabsOwner {
  id: number;
  forYouUserId: string | null;
  isPagesArea: boolean;
}

interface Tab {
  publicId: TabKey;
  type: BoardTabKind;
  name: string | null;
  shortName: string | null;
  isPublic: boolean;
  isDefault: boolean;
  isNarrow: boolean;
  /** The page it is under. Only in a Pages area. */
  parentPublicId: string | null;
}

export const isView = (key: TabKey) =>
  key === TASKS || (VIEWS as readonly string[]).includes(key);

/** How each of a board's own tabs is stored, by its key. */
const viewsOf = (board: TabsOwner): ReadonlyMap<string, BoardTabType> => {
  if (board.isPagesArea) return new Map();
  return board.forYouUserId
    ? new Map([[TASKS, "board"]])
    : new Map(VIEWS.map((type) => [type, type]));
};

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

interface TreeRow {
  id: number;
  parentId: number | null;
}

/** A page and everything under it, out of these. */
const branch = <T extends TreeRow>(rows: T[], id: number): T[] =>
  rows
    .filter((row) => row.id === id)
    .concat(
      rows
        .filter((row) => row.parentId === id)
        .flatMap((row) => branch(rows, row.id)),
    );

/** In the order the tree shows them: what is under a page comes right after it. */
const asTree = <T extends TreeRow>(rows: T[]): T[] => {
  const ids = new Set(rows.map(({ id }) => id));
  return rows
    .filter(({ parentId }) => parentId === null || !ids.has(parentId))
    .flatMap(({ id }) => branch(rows, id));
};

export const getByBoard = async (
  db: dbClient,
  board: TabsOwner,
): Promise<Tab[]> => {
  const rows = await db.query.boardTabs.findMany({
    columns: {
      id: true,
      parentId: true,
      publicId: true,
      type: true,
      name: true,
      shortName: true,
      isPublic: true,
      isDefault: true,
      isNarrow: true,
    },
    with: withFile,
    where: active(board.id),
    orderBy: inOrder,
  });
  if (!rows.length)
    return [...viewsOf(board).keys()].map((key) => ({
      publicId: key,
      type: key as BoardTabKind,
      name: null,
      shortName: null,
      isPublic: false,
      isDefault: false,
      isNarrow: false,
      parentPublicId: null,
    }));
  const publicIds = new Map(rows.map(({ id, publicId }) => [id, publicId]));
  return asTree(rows).map(({ id: _id, parentId, file, ...row }) => ({
    ...row,
    ...(board.forYouUserId && row.type === "board"
      ? { publicId: TASKS, type: TASKS }
      : { publicId: keyOf(row), type: kindOf({ ...row, file }) }),
    parentPublicId: (parentId !== null && publicIds.get(parentId)) || null,
  }));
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
  const views = [...viewsOf(board).values()];
  if (any || !views.length) return;
  let position: string | null = null;
  await tx.insert(boardTabs).values(
    views.map((type) => ({
      publicId: generateUID(),
      boardId,
      type,
      position: (position = generateKeyBetween(position, null)),
      createdBy,
    })),
  );
};

/** Among the tabs with the same parent, at the end unless there is a slot. */
const positionAt = async (
  tx: DbTransaction,
  boardId: number,
  parentId: number | null,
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
        where: and(
          active(boardId),
          parentId === null
            ? isNull(boardTabs.parentId)
            : eq(boardTabs.parentId, parentId),
        ),
        parent: { table: boards, id: boards.id, value: boardId },
      },
      slot,
      tabId,
    )),
  );

const find = (tx: DbTransaction, board: TabsOwner, key: TabKey) => {
  const view = viewsOf(board).get(key);
  return tx.query.boardTabs.findFirst({
    columns: {
      id: true,
      type: true,
      isNarrow: true,
      parentId: true,
      deletedAt: true,
    },
    with: withFile,
    where: and(
      eq(boardTabs.boardId, board.id),
      view
        ? eq(boardTabs.type, view)
        : and(eq(boardTabs.type, "page"), eq(boardTabs.publicId, key)),
    ),
  });
};

/** Null is the top. Undefined when there is no such page to put one under. */
const findParent = async (
  tx: DbTransaction,
  board: TabsOwner,
  key: TabKey | null,
) => {
  if (key === null) return null;
  const parent = await find(tx, board, key);
  return parent?.type === "page" && !parent.deletedAt ? parent.id : undefined;
};

/** A page, removed or not, and everything that is or was under it. */
const getBranch = async (
  tx: DbTransaction | dbClient,
  boardId: number,
  tabId: number,
) =>
  branch(
    await tx
      .select({
        id: boardTabs.id,
        parentId: boardTabs.parentId,
        deletedAt: boardTabs.deletedAt,
      })
      .from(boardTabs)
      .where(eq(boardTabs.boardId, boardId)),
    tabId,
  );

/** Those of a page's branch that were removed together with it. */
const removedTogether = <T extends TreeRow & { deletedAt: Date | null }>(
  rows: T[],
  tabId: number,
) => {
  const at = rows.find(({ id }) => id === tabId)?.deletedAt?.getTime();
  return branch(
    rows.filter(({ deletedAt }) => at && deletedAt?.getTime() === at),
    tabId,
  );
};

/** Says what was missing when the page couldn't be made. */
export const createPage = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    name: string;
    shortName?: string | null;
    content: string;
    /** A page to take the text from, and to put the new one next to. */
    copyOf?: TabKey;
    /** A page to put it under. Left out for a copy, which stays by its page. */
    parent?: TabKey | null;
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
      return "no-source" as const;
    const parentId = source
      ? source.parentId
      : await findParent(tx, input.board, input.parent ?? null);
    if (parentId === undefined) return "no-parent" as const;
    const content = source
      ? copied(await currentContent(tx, source.id))
      : input.content;
    const publicId = generateUID();
    const [tab] = await tx
      .insert(boardTabs)
      .values({
        publicId,
        boardId: input.board.id,
        type: "page",
        name: input.name,
        shortName: input.shortName,
        parentId,
        position: await positionAt(
          tx,
          input.board.id,
          parentId,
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
    return { publicId };
  });

/**
 * A page that shows a file on GitHub. Both have the same public ID. Null when
 * there is no such page to put it under.
 */
export const createFilePage = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    name: string;
    file: GitHubFilePlace;
    parent?: TabKey | null;
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    const { board, name, createdBy } = input;
    await open(tx, board, createdBy);
    const parentId = await findParent(tx, board, input.parent ?? null);
    if (parentId === undefined) return null;
    const publicId = generateUID();
    const [tab] = await tx
      .insert(boardTabs)
      .values({
        publicId,
        boardId: board.id,
        type: "page",
        name,
        parentId,
        position: await positionAt(tx, board.id, parentId),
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

/** Says what was wrong when the tab couldn't be changed. */
export const update = async (
  db: dbClient,
  input: {
    board: TabsOwner;
    key: TabKey;
    name?: string;
    shortName?: string | null;
    isPublic?: boolean;
    isDefault?: true;
    isNarrow?: boolean;
    /** Without a parent it stays where it is, or goes where its neighbour is. */
    place?: {
      index?: number;
      after?: TabKey;
      before?: TabKey;
      parent?: TabKey | null;
    };
    updatedBy: string;
  },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.updatedBy);
    const tab = await find(tx, input.board, input.key);
    if (!tab || tab.deletedAt) return "missing" as const;

    let position: string | undefined;
    let parentId = tab.parentId;
    if (input.place) {
      const { index, after, before, parent } = input.place;
      const anchorKey = after ?? before;
      let slot: Slot = { index };
      if (anchorKey) {
        const anchor = await find(tx, input.board, anchorKey);
        if (!anchor || anchor.deletedAt || anchor.id === tab.id)
          return "no-anchor" as const;
        slot = after ? { afterId: anchor.id } : { beforeId: anchor.id };
        parentId = anchor.parentId;
      } else if (parent !== undefined) {
        const found = await findParent(tx, input.board, parent);
        if (found === undefined) return "no-parent" as const;
        parentId = found;
      }
      if (
        parentId !== null &&
        parentId !== tab.parentId &&
        (await getBranch(tx, input.board.id, tab.id)).some(
          ({ id }) => id === parentId,
        )
      )
        return "inside-itself" as const;
      position = await positionAt(tx, input.board.id, parentId, slot, tab.id);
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
        shortName: input.shortName,
        isPublic: input.isPublic,
        isDefault: input.isDefault,
        isNarrow: input.isNarrow,
        parentId,
        position,
      })
      .where(eq(boardTabs.id, tab.id));
    return "done" as const;
  });

/**
 * Only pages can be removed, and what is under one goes along. False when the
 * board has no such page.
 */
export const remove = async (
  db: dbClient,
  input: { board: TabsOwner; key: TabKey; deletedBy: string },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.deletedBy);
    const tab = await find(tx, input.board, input.key);
    if (tab?.type !== "page" || tab.deletedAt) return false;
    const gone = (await getBranch(tx, input.board.id, tab.id)).filter(
      ({ deletedAt }) => !deletedAt,
    );
    await tx
      .update(boardTabs)
      .set({
        deletedAt: new Date(),
        deletedBy: input.deletedBy,
        isDefault: false,
      })
      .where(
        inArray(
          boardTabs.id,
          gone.map(({ id }) => id),
        ),
      );
    return true;
  });

/**
 * Brings a removed tab back, at the end, with what was removed along with it.
 * When the page it was under is gone, it comes back at the top.
 */
export const restore = async (
  db: dbClient,
  input: { board: TabsOwner; key: TabKey; restoredBy: string },
) =>
  db.transaction(async (tx) => {
    await open(tx, input.board, input.restoredBy);
    const tab = await find(tx, input.board, input.key);
    if (!tab) return false;
    if (!tab.deletedAt) return true;
    const parent = tab.parentId
      ? await tx.query.boardTabs.findFirst({
          columns: { id: true },
          where: and(active(input.board.id), eq(boardTabs.id, tab.parentId)),
        })
      : undefined;
    const parentId = parent?.id ?? null;
    const position = await positionAt(tx, input.board.id, parentId);
    const back = removedTogether(
      await getBranch(tx, input.board.id, tab.id),
      tab.id,
    );
    await tx
      .update(boardTabs)
      .set({
        deletedAt: null,
        deletedBy: null,
        // Whoever brings it back may not know that visitors could see it.
        isPublic: false,
      })
      .where(
        inArray(
          boardTabs.id,
          back.map(({ id }) => id),
        ),
      );
    await tx
      .update(boardTabs)
      .set({ parentId, position })
      .where(eq(boardTabs.id, tab.id));
    return true;
  });

const newest = { orderBy: [desc(pageVersions.id)], limit: 1 };

/** What was removed along with a page is counted, and not listed by itself. */
export const getRemoved = async (db: dbClient, boardId: number) => {
  const rows = await db.query.boardTabs.findMany({
    columns: {
      id: true,
      parentId: true,
      publicId: true,
      type: true,
      name: true,
      deletedAt: true,
    },
    with: {
      deletedBy: { columns: { name: true } },
      versions: { columns: { content: true }, ...newest },
      file: { columns: { id: true, repository: true, path: true } },
    },
    where: and(eq(boardTabs.boardId, boardId), isNotNull(boardTabs.deletedAt)),
    orderBy: [desc(boardTabs.deletedAt)],
  });
  const removedAt = new Map(
    rows.map(({ id, deletedAt }) => [id, deletedAt?.getTime()]),
  );
  const first = rows.filter(
    ({ parentId, deletedAt }) =>
      parentId === null || removedAt.get(parentId) !== deletedAt?.getTime(),
  );
  return first.map(({ id, deletedAt, deletedBy, versions, file, ...row }) => ({
    name: row.name,
    subpageCount: removedTogether(
      rows.map(({ id, parentId, deletedAt }) => ({ id, parentId, deletedAt })),
      id,
    ).slice(1).length,
    publicId: keyOf(row),
    type: kindOf({ ...row, file }),
    file: file && `${file.repository}/${file.path}`,
    content: versions[0]?.content ?? "",
    removedAt: deletedAt ?? new Date(),
    removedBy: deletedBy?.name ?? null,
  }));
};

/** A removed page and what was removed along with it. None if it isn't there. */
const removedBranch = async (
  db: dbClient | DbTransaction,
  input: { boardId: number; pagePublicId: string },
) => {
  const page = await db.query.boardTabs.findFirst({
    columns: { id: true },
    where: and(
      eq(boardTabs.boardId, input.boardId),
      eq(boardTabs.publicId, input.pagePublicId),
      eq(boardTabs.type, "page"),
      isNotNull(boardTabs.deletedAt),
    ),
  });
  if (!page) return [];
  return removedTogether(
    await getBranch(db, input.boardId, page.id),
    page.id,
  ).map(({ id }) => id);
};

/** Whether files would go with it if this removed page is deleted for good. */
export const hasRemovedFiles = async (
  db: dbClient,
  input: { boardId: number; pagePublicId: string },
) =>
  (await pageAttachmentRepo.getKeys(db, await removedBranch(db, input)))
    .length > 0;

/**
 * Deletes a removed page for good, with its history and comments, and what was
 * removed along with it. Returns where the files on all of those are kept, or
 * null when the board has no such page, or still has it among its tabs.
 */
export const deleteRemoved = async (
  db: dbClient,
  input: { boardId: number; pagePublicId: string },
) =>
  db.transaction(async (tx) => {
    // So none of them can be brought back in between.
    await tx
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.id, input.boardId))
      .for("no key update");
    const ids = await removedBranch(tx, input);
    if (!ids.length) return null;
    const s3Keys = await pageAttachmentRepo.getKeys(tx, ids);
    await tx.delete(boardTabs).where(inArray(boardTabs.id, ids));
    return s3Keys;
  });

/** Where a page is, whether it has a text of its own or shows a file. */
export const getPlace = async (db: dbClient, pagePublicId: string) => {
  const tab = await db.query.boardTabs.findFirst({
    columns: { id: true },
    with: {
      board: {
        columns: {
          id: true,
          publicId: true,
          workspaceId: true,
          createdBy: true,
          type: true,
          forYouUserId: true,
          isPagesArea: true,
          deletedAt: true,
        },
        with: { workspace: { columns: { publicId: true } } },
      },
      ...withFile,
    },
    where: and(
      eq(boardTabs.publicId, pagePublicId),
      eq(boardTabs.type, "page"),
      isNull(boardTabs.deletedAt),
    ),
  });
  if (!tab || tab.board.deletedAt) return null;
  return { board: tab.board, isFile: !!tab.file };
};

/**
 * Takes a page off its board and puts it in the Pages area, at the end of what
 * is under `parent`. It stays the same page, so everything on it comes along.
 */
export const moveToArea = async (
  db: dbClient,
  input: {
    from: TabsOwner;
    to: TabsOwner;
    key: TabKey;
    parent: TabKey | null;
  },
) =>
  db.transaction(async (tx) => {
    const { from, to } = input;
    // In ID order, so two moves at once can't wait for each other.
    await tx
      .select({ id: boards.id })
      .from(boards)
      .where(inArray(boards.id, [from.id, to.id]))
      .orderBy(asc(boards.id))
      .for("no key update");
    const tab = await find(tx, from, input.key);
    if (tab?.type !== "page" || tab.deletedAt) return "missing" as const;
    const parentId = await findParent(tx, to, input.parent);
    if (parentId === undefined) return "no-parent" as const;
    await tx
      .update(boardTabs)
      .set({
        boardId: to.id,
        parentId,
        position: await positionAt(tx, to.id, parentId),
        isPublic: false,
        isDefault: false,
      })
      .where(eq(boardTabs.id, tab.id));
    return "done" as const;
  });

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
          isPagesArea: true,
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
    /** Only new numbers: a few versions a day are enough of an agent's own. */
    isRefresh?: boolean;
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
    const connectionId = currentAgent()?.connectionId ?? null;
    // An agent saves once it is done, not while it is writing.
    const isRefresh = !!input.isRefresh && !!connectionId;
    const sameVersionFor =
      isRefresh && latest?.isRefresh
        ? SAME_REFRESH_MS
        : connectionId
          ? 0
          : SAME_VERSION_MS;
    const goesOn =
      latest &&
      !input.keepPrevious &&
      latest.createdBy === input.createdBy &&
      latest.agentConnectionId === connectionId &&
      now.getTime() - latest.createdAt.getTime() < sameVersionFor &&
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
        isRefresh,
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
      shortName: boardTabs.shortName,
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
    rows.map(async ({ tabId, publicId, name, shortName, isNarrow }) => ({
      publicId,
      shortName,
      isNarrow,
      name: name ?? "",
      content: forVisitors(withoutQuestions(await currentContent(db, tabId))),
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

/** A question is asked in one place, and a file is on one page. */
const copied = (content: string) => forCopy(withoutQuestions(content));

/** Everything needed to give another board the same tabs. */
export const getForCopy = async (db: dbClient, boardId: number) => {
  const rows = await db.query.boardTabs.findMany({
    columns: {
      id: true,
      type: true,
      name: true,
      shortName: true,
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
      content: row.type === "page" ? copied(await currentContent(db, id)) : "",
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
