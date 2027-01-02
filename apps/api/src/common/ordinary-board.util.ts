import { BadRequestException } from "@nestjs/common";

/**
 * Fork addition. A For you area and a workspace's Pages area are stored as
 * boards, for their pages. The rest of what a board can do would take one away
 * from whose it is, show it to others, or put cards where nobody looks for them.
 */
export const assertOrdinaryBoard = (board: {
  forYouUserId: string | null;
  isPagesArea: boolean;
}): void => {
  if (board.forYouUserId)
    throw new BadRequestException(
      "This is someone's For you area, not a board. It holds pages, and can't have cards, be shared, copied, moved or deleted.",
    );
  if (board.isPagesArea)
    throw new BadRequestException(
      "This is the workspace's Pages area, not a board. It holds pages, and can't have cards, be shared, copied, moved or deleted.",
    );
};
