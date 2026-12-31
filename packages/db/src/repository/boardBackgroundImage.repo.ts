// Fork addition: images uploaded to use behind boards.
import { and, desc, eq, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { boardBackgroundImages } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

export const create = async (
  db: dbClient,
  input: {
    workspaceId: number;
    contentType: string;
    size: number;
    s3Key: string;
    createdBy: string;
  },
) => {
  const [result] = await db
    .insert(boardBackgroundImages)
    .values({ publicId: generateUID(), ...input })
    .returning({
      publicId: boardBackgroundImages.publicId,
      s3Key: boardBackgroundImages.s3Key,
    });

  return result;
};

export const getAllByWorkspaceId = (db: dbClient, workspaceId: number) =>
  db.query.boardBackgroundImages.findMany({
    columns: { publicId: true, s3Key: true },
    where: and(
      eq(boardBackgroundImages.workspaceId, workspaceId),
      isNull(boardBackgroundImages.deletedAt),
    ),
    orderBy: [
      desc(boardBackgroundImages.createdAt),
      desc(boardBackgroundImages.id),
    ],
  });

export const getByPublicId = (
  db: dbClient,
  input: { publicId: string; workspaceId: number },
) =>
  db.query.boardBackgroundImages.findFirst({
    columns: { id: true, publicId: true, s3Key: true, createdBy: true },
    where: and(
      eq(boardBackgroundImages.publicId, input.publicId),
      eq(boardBackgroundImages.workspaceId, input.workspaceId),
      isNull(boardBackgroundImages.deletedAt),
    ),
  });

export const softDelete = (db: dbClient, id: number) =>
  db
    .update(boardBackgroundImages)
    .set({ deletedAt: new Date() })
    .where(eq(boardBackgroundImages.id, id));
