// Fork addition: the files people and agents add to a page.
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { boardTabs, pageAttachments } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

const onPage = (tabId: number) =>
  and(eq(pageAttachments.tabId, tabId), isNull(pageAttachments.deletedAt));

/** Oldest first, so that a new one goes at the end. */
export const getByTabId = (db: dbClient, tabId: number) =>
  db.query.pageAttachments.findMany({
    columns: {
      publicId: true,
      originalFilename: true,
      contentType: true,
      size: true,
      s3Key: true,
      createdBy: true,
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
    where: onPage(tabId),
    orderBy: [asc(pageAttachments.id)],
  });

export const count = (db: dbClient, tabId: number) =>
  db.$count(pageAttachments, onPage(tabId));

/** One that is still on its page. */
export const getByPublicId = (db: dbClient, publicId: string) =>
  db.query.pageAttachments.findFirst({
    columns: { id: true, s3Key: true, createdBy: true },
    with: { tab: { columns: { publicId: true } } },
    where: and(
      eq(pageAttachments.publicId, publicId),
      isNull(pageAttachments.deletedAt),
    ),
  });

/** Of these, the ones that are on this page. */
export const getOnPage = (
  db: dbClient,
  input: { tabId: number; publicIds: string[] },
) =>
  db
    .select({
      publicId: pageAttachments.publicId,
      name: pageAttachments.originalFilename,
    })
    .from(pageAttachments)
    .where(
      and(
        onPage(input.tabId),
        inArray(pageAttachments.publicId, input.publicIds),
      ),
    )
    .orderBy(asc(pageAttachments.id));

/** Where the files of a page are kept, for when it is deleted for good. */
export const getKeys = async (db: dbClient, pagePublicId: string) =>
  (
    await db
      .select({ s3Key: pageAttachments.s3Key })
      .from(pageAttachments)
      .innerJoin(boardTabs, eq(boardTabs.id, pageAttachments.tabId))
      .where(
        and(
          eq(boardTabs.publicId, pagePublicId),
          isNull(pageAttachments.deletedAt),
        ),
      )
  ).map(({ s3Key }) => s3Key);

export const create = async (
  db: dbClient,
  input: {
    tabId: number;
    originalFilename: string;
    contentType: string;
    size: number;
    s3Key: string;
    createdBy: string;
  },
) => {
  const publicId = generateUID();
  await db.insert(pageAttachments).values({ ...input, publicId });
  return publicId;
};

export const remove = (
  db: dbClient,
  input: { id: number; deletedBy: string },
) =>
  db
    .update(pageAttachments)
    .set({ deletedAt: new Date(), deletedBy: input.deletedBy })
    .where(eq(pageAttachments.id, input.id));
