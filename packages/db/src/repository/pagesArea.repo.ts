// Fork addition: the one place in a workspace for its pages, which form a tree.
import { and, eq } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { boards } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

/** Only read where there is no translation, such as by agents and in emails. */
const AREA_NAME = "Pages";

export const findArea = (db: dbClient, workspaceId: number) =>
  db.query.boards.findFirst({
    columns: {
      id: true,
      publicId: true,
      workspaceId: true,
      type: true,
      createdBy: true,
      forYouUserId: true,
      isPagesArea: true,
    },
    where: and(
      eq(boards.workspaceId, workspaceId),
      eq(boards.isPagesArea, true),
    ),
  });

/** The workspace's Pages area, made the first time anyone opens it. */
export const openArea = async (db: dbClient, workspaceId: number) => {
  let area = await findArea(db, workspaceId);
  if (!area) {
    const uid = generateUID();
    // Two people can open it for the first time together.
    await db
      .insert(boards)
      .values({
        publicId: uid,
        slug: `pages-${uid.toLowerCase()}`,
        name: AREA_NAME,
        workspaceId,
        // It is nobody's own, and whoever made a board may edit it.
        createdBy: null,
        isPagesArea: true,
      })
      .onConflictDoNothing();
    area = await findArea(db, workspaceId);
  }
  if (!area) throw new Error("Failed to open a Pages area");
  return area;
};
