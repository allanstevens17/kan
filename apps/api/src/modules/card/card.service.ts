import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";

import * as agentRepo from "@kan/db/repository/agent.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import { CardLabelBoardError } from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as cardCommentRepo from "@kan/db/repository/cardComment.repo";
import * as checklistRepo from "@kan/db/repository/checklist.repo";
import * as githubRepo from "@kan/db/repository/github.repo";
import * as labelRepo from "@kan/db/repository/label.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import { mergeActivities } from "@kan/server/utils/activities";
import { getBoardAgents } from "@kan/server/utils/agents";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import { assertNoNewPausedMentions } from "@kan/server/utils/mention-permissions";
import { sendMentionEmails } from "@kan/server/utils/notifications";
import {
  assertBoardAccess,
  assertCanDelete,
  assertCanEdit,
  assertPermission,
  canSeeMemberEmails,
  filterBoardAssignable,
  hasPermission,
} from "@kan/server/utils/permissions";
import {
  createCardWebhookPayload,
  sendWebhooksForWorkspace,
} from "@kan/server/utils/webhook";
import {
  generateAttachmentUrl,
  generateCoverUrl,
  normalizeDescription,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { assignableAgentIds } from "../../common/assignable.util.js";
import { canShowGitHubFiles } from "../../common/github-files.util.js";
import { badCursorAs400 } from "../../common/pagination.js";
import { publishBoardChange } from "../../common/realtime.js";
import { resolveSlot } from "../../common/resolve-slot.util.js";
import { db } from "../../common/session.util.js";
import { toJson } from "../../common/to-json.util.js";

const log = createLogger("card");

const withoutEmail = <T extends { email?: unknown }>({
  email: _email,
  ...rest
}: T) => rest;

const resolveCardSlot = (
  input: {
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
  },
  listId: number,
  movingCardId?: number,
) =>
  resolveSlot(
    {
      index: input.index,
      after: input.afterCardPublicId,
      before: input.beforeCardPublicId,
    },
    {
      after: "afterCardPublicId",
      before: "beforeCardPublicId",
      sibling: "card in the target list",
    },
    async (publicId) => {
      const anchor = await cardRepo.getByPublicId(db, publicId);
      return anchor &&
        !anchor.deletedAt &&
        !anchor.archivedAt &&
        anchor.listId === listId &&
        anchor.id !== movingCardId
        ? anchor.id
        : undefined;
    },
  );

@Injectable()
export class CardService {
  async create(input: {
    title: string;
    description: string;
    listPublicId: string;
    labelPublicIds: string[];
    memberPublicIds: string[];
    agentPublicIds?: string[];
    position: "start" | "end";
    dueDate?: Date | null;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const list = await listRepo.getWorkspaceAndListIdByListPublicId(
      db,
      input.listPublicId,
    );

    if (!list)
      throw new NotFoundException(
        `List with public ID ${input.listPublicId} not found`,
      );

    await assertPermission(db, userId, list.workspaceId, "card:create");
    await assertBoardAccess(db, userId, {
      id: list.boardId,
      workspaceId: list.workspaceId,
      type: list.boardType,
    });

    // Resolved before the card is created: the labels must belong to the
    // board the card is being created on, and a rejection after cardRepo.create
    // would leave the card behind with a 500 for what is a client-correctable
    // input.
    const labelsToLink = input.labelPublicIds.length
      ? await labelRepo.getAllByPublicIds(db, input.labelPublicIds)
      : [];

    // Every requested label must resolve. Accepting a subset would create the
    // card holding fewer labels than asked for, and report success.
    const requestedLabelIds = [...new Set(input.labelPublicIds)];

    if (labelsToLink.length !== requestedLabelIds.length)
      throw new NotFoundException(
        `Labels with public IDs (${input.labelPublicIds.join(", ")}) not found`,
      );

    const labelsFromAnotherBoard = labelsToLink.filter(
      (label) => label.boardId !== list.boardId,
    );

    if (labelsFromAnotherBoard.length)
      throw new BadRequestException(
        `Labels belong to a different board than list ${input.listPublicId}`,
      );

    const members = input.memberPublicIds.length
      ? await workspaceRepo.getAllMembersByPublicIds(
          db,
          input.memberPublicIds,
          list.workspaceId,
        )
      : [];

    if (members.length !== new Set(input.memberPublicIds).size)
      throw new NotFoundException(
        `Members with public IDs (${input.memberPublicIds.join(", ")}) not found`,
      );

    const assignableMembers = await filterBoardAssignable(
      db,
      { id: list.boardId, type: list.boardType },
      members,
    );

    if (assignableMembers.length !== members.length)
      throw new BadRequestException(
        `Members must be on the board to be assigned`,
      );

    if (members.some((member) => member.status === "paused"))
      throw new BadRequestException(
        `Paused members cannot be assigned to cards`,
      );

    const agentIds = await assignableAgentIds(
      userId,
      {
        id: list.boardId,
        workspaceId: list.workspaceId,
        type: list.boardType,
      },
      input.agentPublicIds ?? [],
    );

    const description = normalizeDescription(input.description);
    await assertNoNewPausedMentions(
      db,
      list.workspaceId,
      null,
      description ?? "",
    );

    const newCard = await cardRepo.create(db, {
      title: input.title,
      description,
      createdBy: userId,
      listId: list.id,
      workspaceId: list.workspaceId,
      position: input.position,
      dueDate: input.dueDate ?? null,
    });

    const newCardId = newCard.id;

    if (!newCardId)
      throw new InternalServerErrorException(`Failed to create card`);

    if (newCardId && labelsToLink.length) {
      const labelsInsert = labelsToLink.map((label) => ({
        cardId: newCardId,
        labelId: label.id,
      }));

      const cardLabels = await cardRepo.bulkCreateCardLabelRelationships(
        db,
        labelsInsert,
      );

      if (!cardLabels.length)
        throw new InternalServerErrorException(
          `Failed to create card label relationships`,
        );

      const cardActivitesInsert = cardLabels.map((cardLabel) => ({
        type: "card.updated.label.added" as const,
        cardId: cardLabel.cardId,
        labelId: cardLabel.labelId,
        createdBy: userId,
      }));

      await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
    }

    if (newCardId && members.length) {
      const membersInsert = members.map((member) => ({
        cardId: newCardId,
        workspaceMemberId: member.id,
      }));

      const cardMembers =
        await cardRepo.bulkCreateCardWorkspaceMemberRelationships(
          db,
          membersInsert,
        );

      if (!cardMembers.length)
        throw new InternalServerErrorException(
          `Failed to create card member relationships`,
        );

      const cardActivitesInsert = cardMembers.map((cardMember) => ({
        type: "card.updated.member.added" as const,
        cardId: cardMember.cardId,
        workspaceMemberId: cardMember.workspaceMemberId,
        createdBy: userId,
      }));

      await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
    }

    await agentRepo.assignToCard(db, newCardId, agentIds, userId);

    if (input.description) {
      void sendMentionEmails({
        db: db,
        cardPublicId: newCard.publicId,
        previousHtml: null,
        nextHtml: input.description,
        commenterUserId: userId,
      });
    }

    // Fire webhooks (non-blocking)
    sendWebhooksForWorkspace(
      db,
      list.workspaceId,
      createCardWebhookPayload(
        "card.created",
        {
          publicId: newCard.publicId,
          title: input.title,
          description: input.description,
          dueDate: input.dueDate ?? null,
          listPublicId: list.publicId,
        },
        {
          boardPublicId: list.boardPublicId,
          boardName: list.boardName,
          listName: list.name,
          user: { id: userId, name: input.userName },
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });

    publishBoardChange(list.boardId, newCard.publicId);

    return this.byId({ cardPublicId: newCard.publicId, userId });
  }

  async addComment(input: {
    cardPublicId: string;
    comment: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertPermission(db, userId, card.workspaceId, "comment:create");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    await assertNoNewPausedMentions(db, card.workspaceId, null, input.comment);

    const newComment = await cardCommentRepo.create(db, {
      comment: input.comment,
      createdBy: userId,
      cardId: card.id,
    });

    if (!newComment?.id)
      throw new InternalServerErrorException(`Failed to create comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.added" as const,
      cardId: card.id,
      commentId: newComment.id,
      toComment: newComment.comment,
      createdBy: userId,
    });

    void sendMentionEmails({
      db: db,
      cardPublicId: input.cardPublicId,
      previousHtml: null,
      nextHtml: input.comment,
      commenterUserId: userId,
      commentId: newComment.id,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.getComment({ ...input, commentPublicId: newComment.publicId });
  }

  async getComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    userId: string;
  }) {
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, input.cardPublicId),
      `Card with public ID ${input.cardPublicId} not found`,
    );

    await assertPermission(db, input.userId, card.workspaceId, "comment:view");
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    const comment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (comment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    return {
      publicId: comment.publicId,
      comment: comment.comment,
      createdBy: comment.createdBy,
      createdAt: comment.createdAt.toISOString(),
      updatedAt: comment.updatedAt?.toISOString() ?? null,
    };
  }

  async updateComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    comment: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const existingComment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (existingComment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    await assertCanEdit(
      db,
      userId,
      card.workspaceId,
      "comment:edit",
      existingComment.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    await assertNoNewPausedMentions(
      db,
      card.workspaceId,
      existingComment.comment,
      input.comment,
    );

    const updatedComment = await cardCommentRepo.update(db, {
      id: existingComment.id,
      comment: input.comment,
    });

    if (!updatedComment?.id)
      throw new InternalServerErrorException(`Failed to update comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.updated" as const,
      cardId: card.id,
      commentId: updatedComment.id,
      fromComment: existingComment.comment,
      toComment: updatedComment.comment,
      createdBy: userId,
    });

    void sendMentionEmails({
      db: db,
      cardPublicId: input.cardPublicId,
      previousHtml: existingComment.comment,
      nextHtml: input.comment,
      commenterUserId: userId,
      commentId: updatedComment.id,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.getComment(input);
  }

  async deleteComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const existingComment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (existingComment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    await assertCanDelete(
      db,
      userId,
      card.workspaceId,
      "comment:delete",
      existingComment.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    const deletedComment = await cardCommentRepo.softDelete(db, {
      commentId: existingComment.id,
      deletedAt: new Date(),
      deletedBy: userId,
    });

    if (!deletedComment)
      throw new InternalServerErrorException(`Failed to delete comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.deleted" as const,
      cardId: card.id,
      commentId: existingComment.id,
      createdBy: userId,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return { publicId: input.commentPublicId };
  }

  private async editableCard(cardPublicId: string, userId: string) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${cardPublicId} not found`,
      );

    await assertPermission(db, userId, card.workspaceId, "card:edit");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    return card;
  }

  private async cardAndLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const label = await labelRepo.getByPublicId(db, input.labelPublicId);

    if (!label)
      throw new NotFoundException(
        `Label with public ID ${input.labelPublicId} not found`,
      );

    return { card, ids: { cardId: card.id, labelId: label.id } };
  }

  private async cardAndMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const member = await workspaceRepo.getMemberByPublicId(
      db,
      input.workspaceMemberPublicId,
      card.workspaceId,
    );

    if (!member)
      throw new NotFoundException(
        `Member with public ID ${input.workspaceMemberPublicId} not found`,
      );

    return { card, member, ids: { cardId: card.id, memberId: member.id } };
  }

  // Adding a label the card already has changes nothing.
  async addLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const { card, ids } = await this.cardAndLabel(input);

    // This path isn't pre-validated, so map the domain error to a 4xx, not a 500.
    const added = await cardRepo
      .createCardLabelRelationship(db, ids)
      .catch((error: unknown) => {
        if (error instanceof CardLabelBoardError)
          throw error.violation === "board_mismatch"
            ? new BadRequestException(error.message)
            : new NotFoundException(error.message);
        throw error;
      });

    if (added) {
      await cardActivityRepo.create(db, {
        type: "card.updated.label.added" as const,
        cardId: card.id,
        labelId: ids.labelId,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  // Removing a label the card doesn't have changes nothing.
  async removeLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const { card, ids } = await this.cardAndLabel(input);

    if (await cardRepo.hardDeleteCardLabelRelationship(db, ids)) {
      await cardActivityRepo.create(db, {
        type: "card.updated.label.removed" as const,
        cardId: card.id,
        labelId: ids.labelId,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  async addMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const { card, member, ids } = await this.cardAndMember(input);

    const [assignable] = await filterBoardAssignable(
      db,
      { id: card.boardId, type: card.boardType },
      [member],
    );

    if (!assignable)
      throw new BadRequestException(`Member is not on this board`);

    if (member.status === "paused")
      throw new BadRequestException(
        `Paused members cannot be assigned to cards`,
      );

    const { success: added } = await cardRepo.createCardMemberRelationship(
      db,
      ids,
    );

    if (added) {
      await cardActivityRepo.create(db, {
        type: "card.updated.member.added" as const,
        cardId: card.id,
        workspaceMemberId: member.id,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  async removeMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const { card, member, ids } = await this.cardAndMember(input);

    const { success: removed } =
      await cardRepo.hardDeleteCardMemberRelationship(db, ids);

    if (removed) {
      await cardActivityRepo.create(db, {
        type: "card.updated.member.removed" as const,
        cardId: card.id,
        workspaceMemberId: member.id,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  async addAgent(input: {
    cardPublicId: string;
    agentPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const agentIds = await assignableAgentIds(
      input.userId,
      { id: card.boardId, workspaceId: card.workspaceId, type: card.boardType },
      [input.agentPublicId],
    );
    if (await agentRepo.assignToCard(db, card.id, agentIds, input.userId))
      publishBoardChange(card.boardId, input.cardPublicId);
    return { success: true };
  }

  // Anyone who can edit the card may take an agent off it.
  async removeAgent(input: {
    cardPublicId: string;
    agentPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const agentIds = (await agentRepo.getCardAssignments(db, card.id))
      .filter(({ publicId }) => publicId === input.agentPublicId)
      .map(({ agentId }) => agentId);
    if (await agentRepo.unassignFromCard(db, card.id, agentIds, input.userId))
      publishBoardChange(card.boardId, input.cardPublicId);
    return { success: true };
  }

  // Cards on public boards can be read signed out, so emails are only shown
  // to workspace members.
  private async getViewableCard(input: {
    cardPublicId: string;
    userId?: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    if (card.workspaceVisibility === "private" || card.archivedAt) {
      const userId = input.userId;

      if (!userId) throw new UnauthorizedException(`User not authenticated`);

      await assertPermission(db, userId, card.workspaceId, "card:view");
      await assertBoardAccess(db, userId, {
        id: card.boardId,
        workspaceId: card.workspaceId,
        type: card.boardType,
      });
      return {
        card,
        isMember: true,
        showEmails: await canSeeMemberEmails(db, userId, card.workspaceId),
      };
    }

    const isMember =
      !!input.userId &&
      (await hasPermission(db, input.userId, card.workspaceId, "card:view"));
    const showEmails =
      isMember &&
      !!input.userId &&
      (await canSeeMemberEmails(db, input.userId, card.workspaceId));
    return { card, isMember, showEmails };
  }

  async byId(input: { cardPublicId: string; userId?: string }) {
    const { card, isMember, showEmails } = await this.getViewableCard(input);

    const result = await cardRepo.getWithListAndMembersByPublicId(
      db,
      input.cardPublicId,
    );

    if (!result)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const attachmentsWithUrls = await Promise.all(
      result.attachments.map(async (attachment) => {
        const [url, downloadUrl] = await Promise.all([
          generateAttachmentUrl(attachment.s3Key),
          generateAttachmentUrl(
            attachment.s3Key,
            undefined,
            attachment.originalFilename,
          ),
        ]);
        return {
          publicId: attachment.publicId,
          contentType: attachment.contentType,
          originalFilename: attachment.originalFilename,
          size: attachment.size,
          createdAt: attachment.createdAt,
          url,
          downloadUrl,
        };
      }),
    );

    const { completedBy, coverAttachment, ...rest } = result;
    const agents = await this.agentsOnCard(
      isMember ? input.userId : undefined,
      card,
      result.checklists.some(({ items }) => items.some(({ agent }) => agent)),
    );
    const resolveAvatarUrl = createAvatarUrlResolver();

    return toJson({
      ...rest,
      // Who did the work is nothing for visitors of a public board.
      completedBy: isMember ? completedBy : null,
      cover:
        coverAttachment && !coverAttachment.deletedAt
          ? {
              attachmentPublicId: coverAttachment.publicId,
              url: await generateCoverUrl(coverAttachment.s3Key),
            }
          : null,
      attachments: attachmentsWithUrls,
      members: showEmails ? result.members : result.members.map(withoutEmail),
      agents: agents.assigned,
      checklists: await Promise.all(
        result.checklists.map(async (checklist) => ({
          ...checklist,
          items: await Promise.all(
            checklist.items.map(async ({ member, agent, ...item }) => ({
              ...item,
              member:
                isMember && member && !member.deletedAt
                  ? {
                      publicId: member.publicId,
                      ...(showEmails && { email: member.email }),
                      user: member.user && {
                        name: member.user.name,
                        image:
                          member.user.image &&
                          (await resolveAvatarUrl(member.user.image)),
                      },
                    }
                  : null,
              agent:
                agents.onBoard.find(
                  ({ publicId }) => publicId === agent?.publicId,
                ) ?? null,
            })),
          ),
        })),
      ),
    });
  }

  /** Those it is assigned to, and all on the board to look step owners up in. */
  private async agentsOnCard(
    userId: string | undefined,
    card: {
      id: number;
      boardId: number;
      workspaceId: number;
      boardType: string;
    },
    ownSteps: boolean,
  ) {
    // Whose agents work here is nothing for visitors of a public board.
    if (!userId) return { assigned: [], onBoard: [] };
    const assignments = await agentRepo.getCardAssignments(db, card.id);
    if (!assignments.length && !ownSteps) return { assigned: [], onBoard: [] };
    const onBoard = await getBoardAgents(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });
    const assigned = assignments.flatMap(({ agentId, assignedBy }) => {
      const agent = onBoard.find(({ id }) => id === agentId);
      return agent ? [{ ...agent, assignedBy }] : [];
    });
    return { assigned, onBoard };
  }

  async getActivities(input: {
    cardPublicId: string;
    limit: number;
    cursor?: string;
    order: "oldest" | "newest";
    onlyComments?: boolean;
    userId?: string;
  }) {
    const { card, isMember, showEmails } = await this.getViewableCard(input);

    const result = await cardActivityRepo
      .getPaginatedActivities(db, card.id, {
        limit: input.limit,
        cursor: input.cursor,
        order: input.order,
        onlyComments: input.onlyComments,
        // Who did the work is nothing for visitors of a public board.
        without: isMember
          ? undefined
          : [
              "card.completed",
              "card.uncompleted",
              "card.updated.checklist.item.assigned",
              "card.updated.checklist.item.unassigned",
            ],
      })
      .catch(badCursorAs400);

    const resolveAvatarUrl = createAvatarUrlResolver();
    const activitiesWithAvatarUrls = await Promise.all(
      result.activities.map(async (activity) => {
        const updatedActivity = { ...activity };

        if (activity.user?.image) {
          const userAvatarUrl = await resolveAvatarUrl(activity.user.image);
          updatedActivity.user = {
            ...activity.user,
            image: userAvatarUrl,
          };
        }

        if (activity.member?.user?.image) {
          const memberAvatarUrl = await resolveAvatarUrl(
            activity.member.user.image,
          );
          updatedActivity.member = {
            ...activity.member,
            user: {
              ...activity.member.user,
              image: memberAvatarUrl,
            },
          };
        }

        if (isMember && activity.agentConnection?.agent.image) {
          const { agent } = activity.agentConnection;
          updatedActivity.agentConnection = {
            ...activity.agentConnection,
            agent: {
              ...agent,
              image: await resolveAvatarUrl(agent.image ?? ""),
            },
          };
        }

        return updatedActivity;
      }),
    );

    const chronologicalActivities =
      input.order === "newest"
        ? [...activitiesWithAvatarUrls].reverse()
        : activitiesWithAvatarUrls;
    const mergedActivities = mergeActivities(chronologicalActivities);
    const orderedActivities = (
      input.order === "newest"
        ? [...mergedActivities].reverse()
        : mergedActivities
    )
      // Whose agents work here is nothing for visitors of a public board.
      .filter(({ assignedAgent }) => isMember || !assignedAgent)
      .map(({ agentConnection: by, assignedAgent, ...activity }) => ({
        ...activity,
        agent:
          isMember && by
            ? { name: by.agent.name, tool: by.tool, image: by.agent.image }
            : null,
        assignedAgent: assignedAgent && {
          publicId: assignedAgent.publicId,
          name: assignedAgent.name,
          tools: [
            ...new Set(assignedAgent.connections.map(({ tool }) => tool)),
          ],
          ownerName: assignedAgent.user.name,
          isOwn: assignedAgent.userId === input.userId,
        },
      }));

    return toJson({
      results: showEmails
        ? orderedActivities
        : orderedActivities.map((activity) => ({
            ...activity,
            user: activity.user && withoutEmail(activity.user),
            member: activity.member && {
              ...activity.member,
              user: activity.member.user && withoutEmail(activity.member.user),
            },
          })),
      nextCursor: result.nextCursor,
    });
  }

  async update(input: {
    cardPublicId: string;
    title?: string;
    description?: string;
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
    listPublicId?: string;
    dueDate?: Date | null;
    completed?: boolean;
    coverAttachmentPublicId?: string | null;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const card = await this.getEditableCard(input);

    if (input.completed && card.boardType === "template")
      throw new BadRequestException(`Template cards cannot be marked done`);

    if (
      card.archivedAt &&
      [
        input.index,
        input.afterCardPublicId,
        input.beforeCardPublicId,
        input.listPublicId,
      ].some((value) => value !== undefined)
    )
      throw new BadRequestException(
        `Archived cards cannot be moved. Unarchive the card first.`,
      );

    const existingCard = await cardRepo.getByPublicId(db, input.cardPublicId);

    let newListId: number | undefined;
    let newList:
      | {
          id: number;
          publicId: string;
          name: string;
          boardId: number;
          workspaceId: number;
          boardType: string;
        }
      | undefined;

    if (input.listPublicId) {
      newList = await listRepo.getByPublicId(db, input.listPublicId);

      if (!newList)
        throw new NotFoundException(
          `List with public ID ${input.listPublicId} not found`,
        );

      if (newList.workspaceId !== card.workspaceId)
        throw new BadRequestException(
          `Target list must be in the same workspace`,
        );

      await assertBoardAccess(db, userId, {
        id: newList.boardId,
        workspaceId: newList.workspaceId,
        type: newList.boardType,
      });

      newListId = newList.id;
    }

    if (!existingCard) {
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    }

    const slot = await resolveCardSlot(
      input,
      newListId ?? existingCard.listId,
      existingCard.id,
    );

    let result:
      | {
          id: number;
          title: string;
          description: string | null;
          publicId: string;
          dueDate: Date | null;
          completedAt: Date | null;
        }
      | undefined;

    const previousDueDate = existingCard.dueDate;
    const normalizedDescription =
      input.description !== undefined
        ? normalizeDescription(input.description)
        : undefined;
    const descriptionChanged =
      normalizedDescription !== undefined &&
      existingCard.description !== normalizedDescription;

    if (descriptionChanged)
      await assertNoNewPausedMentions(
        db,
        card.workspaceId,
        existingCard.description,
        normalizedDescription ?? "",
      );

    const wasCompleted = !!existingCard.completedAt;
    const completedChanged =
      input.completed !== undefined && input.completed !== wasCompleted;
    const coverAttachmentId = await this.coverAttachmentId(
      existingCard.id,
      input.coverAttachmentPublicId,
    );
    const coverChanged =
      coverAttachmentId !== undefined &&
      coverAttachmentId !== existingCard.coverAttachmentId;

    if (
      input.title ||
      normalizedDescription !== undefined ||
      input.dueDate !== undefined ||
      input.completed !== undefined ||
      coverAttachmentId !== undefined
    ) {
      result = await cardRepo.update(
        db,
        {
          ...(input.title && { title: input.title }),
          ...(normalizedDescription !== undefined && {
            description: normalizedDescription,
          }),
          ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
          // Saying so twice keeps when it was done, and by whom.
          ...(completedChanged && {
            completed: input.completed ? { at: new Date(), by: userId } : null,
          }),
          ...(coverChanged && { coverAttachmentId }),
        },
        { cardPublicId: input.cardPublicId },
      );
    }

    if (slot || newListId !== undefined) {
      result = await cardRepo.reorder(db, {
        cardId: existingCard.id,
        slot: slot ?? {},
        newListId: newListId,
      });
    }

    if (!result)
      throw new InternalServerErrorException(`Failed to update card`);

    const activities = [];

    if (input.title && existingCard.title !== input.title) {
      activities.push({
        type: "card.updated.title" as const,
        cardId: result.id,
        createdBy: userId,
        fromTitle: existingCard.title,
        toTitle: input.title,
      });
    }

    if (descriptionChanged) {
      activities.push({
        type: "card.updated.description" as const,
        cardId: result.id,
        createdBy: userId,
        fromDescription: existingCard.description ?? undefined,
        toDescription: normalizedDescription ?? undefined,
      });

      if (normalizedDescription) {
        void sendMentionEmails({
          db: db,
          cardPublicId: input.cardPublicId,
          previousHtml: existingCard.description,
          nextHtml: normalizedDescription,
          commenterUserId: userId,
        });
      }
    }

    if (
      input.dueDate !== undefined &&
      previousDueDate?.getTime() !== input.dueDate?.getTime()
    ) {
      let activityType:
        | "card.updated.dueDate.added"
        | "card.updated.dueDate.updated"
        | "card.updated.dueDate.removed";

      if (!previousDueDate) {
        activityType = "card.updated.dueDate.added";
      } else if (!input.dueDate) {
        activityType = "card.updated.dueDate.removed";
      } else {
        activityType = "card.updated.dueDate.updated";
      }

      activities.push({
        type: activityType,
        cardId: result.id,
        createdBy: userId,
        fromDueDate: previousDueDate ?? undefined,
        toDueDate: input.dueDate ?? undefined,
      });
    }

    if (completedChanged)
      activities.push({
        type: input.completed
          ? ("card.completed" as const)
          : ("card.uncompleted" as const),
        cardId: result.id,
        createdBy: userId,
      });

    if (coverChanged)
      activities.push({
        type: coverAttachmentId
          ? ("card.updated.cover.added" as const)
          : ("card.updated.cover.removed" as const),
        cardId: result.id,
        createdBy: userId,
        attachmentId: coverAttachmentId ?? undefined,
      });

    if (newListId && existingCard.listId !== newListId) {
      activities.push({
        type: "card.updated.list" as const,
        cardId: result.id,
        createdBy: userId,
        fromListId: existingCard.listId,
        toListId: newListId,
      });
    }

    // Moving to another board unassigns anyone who isn't on that board.
    if (newList && newList.boardId !== card.boardId) {
      activities.push(
        ...(await this.clearLostStepOwners(
          card.id,
          {
            id: newList.boardId,
            workspaceId: newList.workspaceId,
            type: newList.boardType,
          },
          userId,
        )),
      );
      const assignees = await cardRepo.getAssignees(db, card.id);
      const keep = new Set(
        (
          await filterBoardAssignable(
            db,
            { id: newList.boardId, type: newList.boardType },
            assignees,
          )
        ).map((member) => member.id),
      );

      for (const member of assignees.filter((m) => !keep.has(m.id))) {
        await cardRepo.hardDeleteCardMemberRelationship(db, {
          cardId: card.id,
          memberId: member.id,
        });
        activities.push({
          type: "card.updated.member.removed" as const,
          cardId: card.id,
          workspaceMemberId: member.id,
          createdBy: userId,
        });
      }
    }

    if (activities.length > 0) {
      await cardActivityRepo.bulkCreate(db, activities);
    }

    if (newList && newList.boardId !== card.boardId) {
      const canOpen = new Set(
        (
          await agentRepo.getForBoard(db, {
            id: newList.boardId,
            workspaceId: newList.workspaceId,
            type: newList.boardType,
          })
        ).flatMap((agent) => (agent.canOpen ? [agent.id] : [])),
      );
      const lost = (await agentRepo.getCardAssignments(db, card.id))
        .map(({ agentId }) => agentId)
        .filter((agentId) => !canOpen.has(agentId));
      await agentRepo.unassignFromCard(db, card.id, lost, userId);
    }

    const webhookChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (input.title && existingCard.title !== input.title) {
      webhookChanges.title = { from: existingCard.title, to: input.title };
    }
    if (descriptionChanged) {
      webhookChanges.description = {
        from: existingCard.description,
        to: normalizedDescription,
      };
    }
    if (
      input.dueDate !== undefined &&
      previousDueDate?.getTime() !== input.dueDate?.getTime()
    ) {
      webhookChanges.dueDate = { from: previousDueDate, to: input.dueDate };
    }
    if (completedChanged)
      webhookChanges.completedAt = {
        from: existingCard.completedAt,
        to: result.completedAt,
      };
    // newList is set exactly when listPublicId was given and resolved.
    const movedToList =
      newList && existingCard.listId !== newList.id ? newList : undefined;
    const movedToNewList = Boolean(movedToList);
    const currentWebhookListPublicId =
      movedToList?.publicId ?? existingCard.list.publicId;
    const currentWebhookListName = movedToList?.name ?? existingCard.list.name;

    if (movedToList) {
      webhookChanges.listPublicId = {
        from: existingCard.list.publicId,
        to: movedToList.publicId,
      };
    }

    // Fire webhooks (non-blocking)
    sendWebhooksForWorkspace(
      db,
      card.workspaceId,
      createCardWebhookPayload(
        movedToNewList ? "card.moved" : "card.updated",
        {
          publicId: result.publicId,
          title: result.title,
          description: result.description,
          dueDate: result.dueDate,
          completedAt: result.completedAt,
          listPublicId: currentWebhookListPublicId,
        },
        {
          boardPublicId: card.boardPublicId,
          boardName: card.boardName,
          listName: currentWebhookListName,
          user: { id: userId, name: input.userName },
          changes:
            Object.keys(webhookChanges).length > 0 ? webhookChanges : undefined,
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });

    publishBoardChange(card.boardId, input.cardPublicId);
    if (newList && newList.boardId !== card.boardId)
      publishBoardChange(newList.boardId, input.cardPublicId);

    return this.byId(input);
  }

  /** Undefined leaves the cover as it is, null takes it off. */
  private async coverAttachmentId(
    cardId: number,
    attachmentPublicId: string | null | undefined,
  ) {
    if (!attachmentPublicId) return attachmentPublicId as null | undefined;
    const attachment = await cardAttachmentRepo.getByPublicId(
      db,
      attachmentPublicId,
    );
    if (!attachment || attachment.deletedAt || attachment.cardId !== cardId)
      throw new NotFoundException(
        `Attachment with public ID ${attachmentPublicId} not found on this card`,
      );
    if (!attachment.contentType.startsWith("image/"))
      throw new BadRequestException(`Only an image can be the cover`);
    return attachment.id;
  }

  /** Takes steps off anyone who can't open the board the card moved to. */
  private async clearLostStepOwners(
    cardId: number,
    board: { id: number; workspaceId: number; type: string },
    userId: string,
  ) {
    const items = await checklistRepo.getOwnedItems(db, cardId);
    if (!items.length) return [];

    const members = items.flatMap(({ workspaceMemberId, role }) =>
      workspaceMemberId && role ? [{ id: workspaceMemberId, role }] : [],
    );
    const keepMembers = new Set(
      (await filterBoardAssignable(db, board, members)).map(({ id }) => id),
    );
    const keepAgents = new Set(
      (await agentRepo.getForBoard(db, board)).flatMap(({ id, canOpen }) =>
        canOpen ? [id] : [],
      ),
    );
    const lost = items.filter(({ workspaceMemberId, agentId }) =>
      workspaceMemberId
        ? !keepMembers.has(workspaceMemberId)
        : agentId && !keepAgents.has(agentId),
    );
    await checklistRepo.clearItemOwners(
      db,
      lost.map(({ id }) => id),
    );
    return lost.map((item) => ({
      type: "card.updated.checklist.item.unassigned" as const,
      cardId,
      createdBy: userId,
      toTitle: item.title,
      workspaceMemberId: item.workspaceMemberId ?? undefined,
      assignedAgentId: item.agentId ?? undefined,
    }));
  }

  async delete(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanDelete(
      db,
      userId,
      card.workspaceId,
      "card:delete",
      card.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    // Fetched first: the webhook describes the card as it was.
    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);

    await cardRepo.softDelete(db, {
      cardId: card.id,
      deletedAt: new Date(),
      deletedBy: userId,
    });

    await cardActivityRepo.create(db, {
      type: "card.deleted",
      cardId: card.id,
      createdBy: userId,
    });

    if (fullCard) this.sendCardWebhook("card.deleted", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return { success: true };
  }

  async archive(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const card = await this.getEditableCard(input);

    if (card.boardType === "template")
      throw new BadRequestException(`Template cards cannot be archived`);

    const archived = await cardRepo.archive(db, {
      cardId: card.id,
      archivedAt: new Date(),
      archivedBy: input.userId,
    });

    if (!archived) throw new BadRequestException(`Card is already archived`);

    await cardActivityRepo.create(db, {
      type: "card.archived",
      cardId: card.id,
      createdBy: input.userId,
    });

    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);
    if (fullCard) this.sendCardWebhook("card.archived", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.byId(input);
  }

  async unarchive(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const card = await this.getEditableCard(input);

    if (!card.archivedAt) throw new BadRequestException(`Card is not archived`);

    const list = await cardRepo.unarchive(db, {
      cardId: card.id,
      boardId: card.boardId,
      listPublicId: card.listPublicId,
    });

    if (!list)
      throw new BadRequestException(
        `Could not unarchive the card. Its board needs at least one list.`,
      );

    await cardActivityRepo.create(db, {
      type: "card.unarchived",
      cardId: card.id,
      createdBy: input.userId,
      toListId: list.id,
    });

    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);
    if (fullCard)
      this.sendCardWebhook("card.unarchived", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.byId(input);
  }

  private async getEditableCard(input: {
    cardPublicId: string;
    userId: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanEdit(
      db,
      input.userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    return card;
  }

  private sendCardWebhook(
    event: "card.archived" | "card.unarchived" | "card.deleted",
    card: { workspaceId: number; boardPublicId: string; boardName: string },
    fullCard: NonNullable<Awaited<ReturnType<typeof cardRepo.getByPublicId>>>,
    user: { userId: string; userName: string },
  ) {
    sendWebhooksForWorkspace(
      db,
      card.workspaceId,
      createCardWebhookPayload(
        event,
        {
          publicId: fullCard.publicId,
          title: fullCard.title,
          description: fullCard.description,
          dueDate: fullCard.dueDate,
          completedAt: fullCard.completedAt,
          listPublicId: fullCard.list.publicId,
        },
        {
          boardPublicId: card.boardPublicId,
          boardName: card.boardName,
          listName: fullCard.list.name,
          user: { id: user.userId, name: user.userName },
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });
  }

  async duplicate(input: {
    cardPublicId: string;
    listPublicId: string;
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
    title?: string;
    copyLabels: boolean;
    copyMembers: boolean;
    copyChecklists: boolean;
    userId: string;
  }) {
    const { userId } = input;
    const sourceCardMeta = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!sourceCardMeta)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertPermission(
      db,
      userId,
      sourceCardMeta.workspaceId,
      "card:create",
    );
    await assertBoardAccess(db, userId, {
      id: sourceCardMeta.boardId,
      workspaceId: sourceCardMeta.workspaceId,
      type: sourceCardMeta.boardType,
    });

    const targetList = await listRepo.getWorkspaceAndListIdByListPublicId(
      db,
      input.listPublicId,
    );

    if (!targetList)
      throw new NotFoundException(
        `List with public ID ${input.listPublicId} not found`,
      );

    if (targetList.workspaceId !== sourceCardMeta.workspaceId)
      throw new BadRequestException(
        `Target list must be in the same workspace`,
      );

    await assertBoardAccess(db, userId, {
      id: targetList.boardId,
      workspaceId: targetList.workspaceId,
      type: targetList.boardType,
    });

    const sourceCard = await cardRepo.getWithListAndMembersByPublicId(
      db,
      input.cardPublicId,
    );

    if (!sourceCard)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    // Checked before the card exists. cardRepo.create opens its own
    // transaction, so the router cannot roll it back: a refusal after this
    // point leaves a duplicate behind, and the caller retrying as the error
    // message suggests would make a second one.
    const sourceLabels = sourceCard.labels;
    const sourceLabelRecords =
      input.copyLabels && sourceLabels.length
        ? await labelRepo.getAllByPublicIds(
            db,
            sourceLabels.map((label) => label.publicId),
          )
        : [];

    if (
      sourceLabelRecords.some((label) => label.boardId !== targetList.boardId)
    )
      throw new BadRequestException(
        `Cannot copy labels to a list on a different board. Labels belong to a board, so duplicate with copyLabels: false when the target list is on another board.`,
      );

    const slot = await resolveCardSlot(input, targetList.id);

    const newCard = await cardRepo.create(db, {
      title: input.title ?? sourceCard.title,
      description: normalizeDescription(sourceCard.description),
      createdBy: userId,
      listId: targetList.id,
      workspaceId: targetList.workspaceId,
      position: slot ?? "end",
      dueDate: sourceCard.dueDate ?? null,
    });

    if (input.copyLabels && sourceLabelRecords.length) {
      const labels = sourceLabelRecords;
      if (labels.length) {
        const labelsInsert = labels.map((label) => ({
          cardId: newCard.id,
          labelId: label.id,
        }));
        await cardRepo.bulkCreateCardLabelRelationships(db, labelsInsert);
        const cardActivitesInsert = labels.map((cardLabel) => ({
          type: "card.updated.label.added" as const,
          cardId: newCard.id,
          labelId: cardLabel.id,
          createdBy: userId,
        }));
        await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
      }
    }

    if (input.copyMembers && sourceCard.members.length) {
      const memberPublicIds = sourceCard.members.map((m) => m.publicId);
      // Drop anyone who isn't on the target board (e.g. copying a card
      // from a board they're on to one they aren't).
      const members = await filterBoardAssignable(
        db,
        { id: targetList.boardId, type: targetList.boardType },
        (
          await workspaceRepo.getAllMembersByPublicIds(
            db,
            memberPublicIds,
            sourceCardMeta.workspaceId,
          )
        ).filter((member) => member.status !== "paused"),
      );
      if (members.length) {
        const membersInsert = members.map((member) => ({
          cardId: newCard.id,
          workspaceMemberId: member.id,
        }));
        await cardRepo.bulkCreateCardWorkspaceMemberRelationships(
          db,
          membersInsert,
        );
        const cardActivitesInsert = members.map((member) => ({
          type: "card.updated.member.added" as const,
          cardId: newCard.id,
          workspaceMemberId: member.id,
          createdBy: userId,
        }));
        await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
      }
    }

    // A copy is a new piece of work, so only for agents this user may assign.
    if (input.copyMembers) {
      const onSource = new Set(
        (await agentRepo.getCardAssignments(db, sourceCardMeta.id)).map(
          ({ agentId }) => agentId,
        ),
      );
      if (onSource.size) {
        const agents = await getBoardAgents(db, userId, {
          id: targetList.boardId,
          workspaceId: targetList.workspaceId,
          type: targetList.boardType,
        });
        await agentRepo.assignToCard(
          db,
          newCard.id,
          agents.flatMap(({ id, canAssign }) =>
            canAssign && onSource.has(id) ? [id] : [],
          ),
          userId,
        );
      }
    }

    if (input.copyChecklists && sourceCard.checklists.length) {
      const ownerOf = await this.stepOwnersForCopy(
        input.copyMembers ? sourceCard.checklists : [],
        {
          id: targetList.boardId,
          workspaceId: targetList.workspaceId,
          type: targetList.boardType,
        },
        userId,
      );
      for (const checklist of sourceCard.checklists) {
        const newChecklist = await checklistRepo.create(db, {
          cardId: newCard.id,
          name: checklist.name,
          createdBy: userId,
        });
        if (!newChecklist?.id) continue;
        if (checklist.items.length) {
          for (const item of checklist.items) {
            await checklistRepo.createItem(db, {
              checklistId: newChecklist.id,
              title: item.title,
              createdBy: userId,
              completed: false,
              dueDate: item.dueDate,
              ...ownerOf(item),
            });
          }
        }
        await cardActivityRepo.create(db, {
          type: "card.updated.checklist.added",
          cardId: newCard.id,
          toTitle: newChecklist.name,
          createdBy: userId,
        });
      }
    }

    // On another board, other people can see them.
    if (
      targetList.boardId === sourceCardMeta.boardId ||
      (await canShowGitHubFiles(userId, targetList.workspaceId))
    )
      await githubRepo.copyToCard(db, {
        from: sourceCardMeta.id,
        to: newCard.id,
        createdBy: userId,
      });

    publishBoardChange(targetList.boardId, newCard.publicId);

    return this.byId({ cardPublicId: newCard.publicId, userId: input.userId });
  }

  /** A copy's steps keep their owners where this user may assign them. */
  private async stepOwnersForCopy(
    checklists: {
      items: {
        member: { publicId: string } | null;
        agent: { publicId: string } | null;
      }[];
    }[],
    board: { id: number; workspaceId: number; type: string },
    userId: string,
  ) {
    const items = checklists.flatMap(({ items }) => items);
    const memberPublicIds = items.flatMap(({ member }) =>
      member ? [member.publicId] : [],
    );
    const members = memberPublicIds.length
      ? await filterBoardAssignable(
          db,
          board,
          (
            await workspaceRepo.getAllMembersByPublicIds(
              db,
              [...new Set(memberPublicIds)],
              board.workspaceId,
            )
          ).filter((member) => member.status !== "paused"),
        )
      : [];
    const agents = items.some(({ agent }) => agent)
      ? (await getBoardAgents(db, userId, board)).filter(
          ({ canAssign }) => canAssign,
        )
      : [];
    const idOf = (
      found: { id: number; publicId: string }[],
      wanted: { publicId: string } | null,
    ) => found.find(({ publicId }) => publicId === wanted?.publicId)?.id;

    return (item: (typeof items)[number]) => ({
      workspaceMemberId: idOf(members, item.member),
      agentId: idOf(agents, item.agent),
    });
  }
}
