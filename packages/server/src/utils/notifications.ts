import type { dbClient } from "@kan/db/client";
import { currentAgent } from "@kan/db/agent-context";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as notificationRepo from "@kan/db/repository/notification.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import { sendEmail } from "@kan/email";
import { createLogger } from "@kan/logger";
import { env } from "@kan/shared/env";

import { getNewMentionPublicIds } from "./mention-notifications";
import { hasBoardAccess } from "./permissions";

const log = createLogger("notifications");

interface MentionInput {
  db: dbClient;
  previousHtml: string | null;
  nextHtml: string;
  commenterUserId: string;
}

export async function sendMentionEmails({
  cardPublicId,
  commentId,
  ...input
}: MentionInput & { cardPublicId: string; commentId?: number }) {
  const { db, previousHtml, nextHtml } = input;
  try {
    if (!getNewMentionPublicIds(previousHtml, nextHtml).length) return;

    const card = await cardRepo.getWithListAndMembersByPublicId(
      db,
      cardPublicId,
    );
    if (!card?.list.board) return;

    await emailMentioned(input, {
      board: card.list.board,
      title: card.title,
      path: `/cards/${cardPublicId}`,
      record: { cardId: card.id, commentId },
    });
  } catch (error) {
    log.error({ err: error, cardPublicId }, "Error sending mention emails");
  }
}

/** Fork addition: the same for a comment on a board's page. */
export async function sendPageMentionEmails({
  page,
  ...input
}: MentionInput & {
  page: {
    publicId: string;
    name: string | null;
    board: { publicId: string; name: string; isPagesArea: boolean };
  };
}) {
  try {
    if (!getNewMentionPublicIds(input.previousHtml, input.nextHtml).length)
      return;
    await emailMentioned(input, {
      board: page.board,
      title: page.name ?? "",
      path: `${page.board.isPagesArea ? `/pages/${page.publicId}` : `/boards/${page.board.publicId}?view=${page.publicId}`}#comments`,
      buttonLabel: "View page",
    });
  } catch (error) {
    log.error(
      { err: error, pagePublicId: page.publicId },
      "Error sending mention emails",
    );
  }
}

async function emailMentioned(
  { db, previousHtml, nextHtml, commenterUserId }: MentionInput,
  place: {
    board: { publicId: string; name: string };
    title: string;
    path: string;
    buttonLabel?: string;
    record?: { cardId: number; commentId?: number };
  },
) {
  const mentionPublicIds = getNewMentionPublicIds(previousHtml, nextHtml);
  const { board, title } = place;
  const boardName = board.name;

  const boardAccess = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
    db,
    board.publicId,
  );
  if (!boardAccess) return;
  const { workspaceId } = boardAccess;

  const commenter = await userRepo.getById(db, commenterUserId);
  if (!commenter) return;

  const trimmedCommenterName = commenter.name?.trim();
  const commenterName = trimmedCommenterName?.length
    ? trimmedCommenterName
    : commenter.email;

  const membersWithDetails = await memberRepo.getByPublicIdsWithUsers(
    db,
    mentionPublicIds,
    workspaceId,
  );

  // Fork addition: an agent may well want its own person's attention.
  const byAgent = !!currentAgent();

  // Filter out the commenter and anyone who can't see this board, so a
  // private board's name and card title aren't emailed to non-members.
  const membersToNotify = (
    await Promise.all(
      membersWithDetails.map(async (member) =>
        member.user?.id &&
        (byAgent || member.user.id !== commenterUserId) &&
        (await hasBoardAccess(db, member.user.id, boardAccess))
          ? member
          : null,
      ),
    )
  ).filter((member) => member !== null);

  if (membersToNotify.length === 0) return;

  const baseUrl = env("NEXT_PUBLIC_BASE_URL");
  const url = `${baseUrl}${place.path}`;

  log.info(
    {
      path: place.path,
      mentionCount: membersToNotify.length,
      commenterUserId,
    },
    "Sending mention emails",
  );

  await Promise.all(
    membersToNotify.map(async (member) => {
      const userId = member.user?.id;
      const email = member.user?.email ?? member.email;

      // Skip pending members (no userId) - they can be mentioned but won't receive emails
      if (!userId || !email) return;

      try {
        await sendEmail(
          email,
          `${commenterName} mentioned you in a comment on ${title}`,
          "MENTION",
          {
            commenterName,
            boardName,
            cardTitle: title,
            cardUrl: url,
            ...(place.buttonLabel && { buttonLabel: place.buttonLabel }),
          },
        );
        log.info({ email, path: place.path }, "Mention email sent");
      } catch (error) {
        log.error(
          { err: error, email, path: place.path },
          "Failed to send mention email",
        );
        return;
      }

      try {
        await notificationRepo.create(db, {
          type: "mention",
          userId,
          ...place.record,
        });
      } catch (error) {
        log.error(
          { err: error, email, path: place.path },
          "Failed to record mention notification",
        );
      }
    }),
  );
}
