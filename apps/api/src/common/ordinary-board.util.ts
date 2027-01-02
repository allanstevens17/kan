import { BadRequestException } from "@nestjs/common";

/**
 * Fork addition. A For you area is stored as a board, for its tabs and pages.
 * The rest of what a board can do would take it away from whose it is, show it
 * to others, or put cards where nobody looks for them.
 */
export const assertOrdinaryBoard = (board: {
  forYouUserId: string | null;
}): void => {
  if (board.forYouUserId)
    throw new BadRequestException(
      "This is someone's For you area, not a board. It holds pages, and can't have cards, be shared, copied, moved or deleted.",
    );
};
