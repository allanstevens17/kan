// Fork addition: which GitHub accounts a workspace may show files from, and
// where those files are.
import { and, asc, eq, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { githubConnections, githubFiles, githubUsers } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

export const getConnections = (db: dbClient, workspaceId: number) =>
  db.query.githubConnections.findMany({
    where: and(
      eq(githubConnections.workspaceId, workspaceId),
      isNull(githubConnections.deletedAt),
    ),
    orderBy: [asc(githubConnections.account)],
  });

export type GitHubConnection = Awaited<
  ReturnType<typeof getConnections>
>[number];

/**
 * Also changes which repositories a connected account may show files from. Ones
 * this person can't open themselves stay as another admin chose them.
 * Connecting an account again brings its files back.
 */
export const connect = async (
  db: dbClient,
  input: {
    workspaceId: number;
    installationId: number;
    account: string;
    /** The chosen ones, out of those this person can open. */
    repositoryIds: number[];
    reachableIds: number[];
    createdBy: string;
  },
) =>
  db.transaction(async (tx) => {
    const { reachableIds, ...connection } = input;
    const existing = await tx.query.githubConnections.findFirst({
      where: and(
        eq(githubConnections.workspaceId, input.workspaceId),
        eq(githubConnections.installationId, input.installationId),
      ),
    });
    if (!existing) {
      await tx
        .insert(githubConnections)
        .values({ ...connection, publicId: generateUID() });
      return;
    }
    await tx
      .update(githubConnections)
      .set({
        account: input.account,
        repositoryIds: existing.deletedAt
          ? input.repositoryIds
          : [
              ...existing.repositoryIds.filter(
                (id) => !reachableIds.includes(id),
              ),
              ...input.repositoryIds,
            ],
        createdBy: existing.deletedAt ? input.createdBy : undefined,
        deletedAt: null,
      })
      .where(eq(githubConnections.id, existing.id));
  });

export const disconnect = async (
  db: dbClient,
  input: { workspaceId: number; connectionPublicId: string },
) => {
  const rows = await db
    .update(githubConnections)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(githubConnections.workspaceId, input.workspaceId),
        eq(githubConnections.publicId, input.connectionPublicId),
        isNull(githubConnections.deletedAt),
      ),
    )
    .returning({ id: githubConnections.id });
  return rows.length > 0;
};

/** The GitHub accounts someone signed in with. */
export const getUsers = (db: dbClient, userId: string) =>
  db.query.githubUsers.findMany({
    columns: { githubId: true, login: true },
    where: eq(githubUsers.userId, userId),
    orderBy: [asc(githubUsers.id)],
  });

export const saveUser = async (
  db: dbClient,
  input: { userId: string; githubId: number; login: string },
) => {
  await db
    .insert(githubUsers)
    .values(input)
    .onConflictDoUpdate({
      target: [githubUsers.userId, githubUsers.githubId],
      set: { login: input.login },
    });
};

/** What to remember of a file to find it again. */
export interface GitHubFilePlace {
  connectionId: number;
  repositoryId: number;
  repository: string;
  branch: string | null;
  path: string;
}

const fileFields = {
  columns: {
    publicId: true,
    repositoryId: true,
    repository: true,
    branch: true,
    path: true,
  },
  with: { connection: true },
} as const;

const boardFields = {
  columns: {
    id: true,
    publicId: true,
    workspaceId: true,
    type: true,
    deletedAt: true,
  },
} as const;

/** A file that is still on its board or card, and the board that is. */
export const getFile = async (db: dbClient, filePublicId: string) => {
  const row = await db.query.githubFiles.findFirst({
    ...fileFields,
    with: {
      ...fileFields.with,
      tab: {
        columns: { name: true, deletedAt: true },
        with: { board: boardFields },
      },
      card: {
        columns: { publicId: true, deletedAt: true },
        with: { list: { columns: {}, with: { board: boardFields } } },
      },
    },
    where: and(
      eq(githubFiles.publicId, filePublicId),
      isNull(githubFiles.deletedAt),
    ),
  });
  if (!row) return null;
  const { tab, card, ...file } = row;
  const board = tab?.board ?? card?.list.board;
  if (!board || board.deletedAt || (tab ?? card)?.deletedAt) return null;
  return { ...file, board, isOnCard: !!card };
};

export const getCardFiles = (db: dbClient, cardId: number) =>
  db.query.githubFiles.findMany({
    columns: { publicId: true, repository: true, path: true },
    where: and(eq(githubFiles.cardId, cardId), isNull(githubFiles.deletedAt)),
    orderBy: [asc(githubFiles.id)],
  });

export const addToCard = async (
  db: dbClient,
  input: GitHubFilePlace & { cardId: number; createdBy: string },
) => {
  const publicId = generateUID();
  await db.insert(githubFiles).values({ ...input, publicId });
  return publicId;
};

/** The same files on a copy of the card. */
export const copyToCard = async (
  db: dbClient,
  input: { from: number; to: number; createdBy: string },
) => {
  const files = await db.query.githubFiles.findMany({
    columns: {
      connectionId: true,
      repositoryId: true,
      repository: true,
      branch: true,
      path: true,
    },
    where: and(
      eq(githubFiles.cardId, input.from),
      isNull(githubFiles.deletedAt),
    ),
    orderBy: [asc(githubFiles.id)],
  });
  if (files.length)
    await db.insert(githubFiles).values(
      files.map((file) => ({
        ...file,
        publicId: generateUID(),
        cardId: input.to,
        createdBy: input.createdBy,
      })),
    );
};

export const removeFromCard = async (
  db: dbClient,
  input: { cardId: number; filePublicId: string },
) => {
  const rows = await db
    .update(githubFiles)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(githubFiles.cardId, input.cardId),
        eq(githubFiles.publicId, input.filePublicId),
        isNull(githubFiles.deletedAt),
      ),
    )
    .returning({ id: githubFiles.id });
  return rows.length > 0;
};
