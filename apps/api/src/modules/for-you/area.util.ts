import * as forYouRepo from "@kan/db/repository/forYou.repo";
import { generateAvatarUrl } from "@kan/shared/utils";

import { db } from "../../common/session.util.js";

/** Whose For you area a board is, for whoever may open it. */
export const whoseArea = async (
  board: { workspaceId: number; forYouUserId: string | null },
  userId: string,
) => {
  const { workspaceId, forYouUserId } = board;
  if (!forYouUserId) return null;
  const owner = await forYouRepo.getOwner(db, { workspaceId, forYouUserId });
  return {
    memberPublicId: owner?.memberPublicId ?? null,
    name: owner ? (owner.name ?? owner.email) : null,
    image: owner?.image ? await generateAvatarUrl(owner.image) : null,
    isYou: forYouUserId === userId,
  };
};
