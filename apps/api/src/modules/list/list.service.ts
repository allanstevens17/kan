import { Injectable, InternalServerErrorException } from "@nestjs/common";

import type { ListColour } from "@kan/shared/constants";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as activityRepo from "@kan/db/repository/cardActivity.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import {
  assertBoardAccess,
  assertCanDelete,
  assertCanEdit,
  assertContainedDeletesNotRevoked,
  assertPermission,
} from "@kan/server/utils/permissions";
import { isListColour } from "@kan/shared/constants";

import { assertFound } from "../../common/assert-found.util.js";
import { assertOrdinaryBoard } from "../../common/ordinary-board.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { resolveSlot } from "../../common/resolve-slot.util.js";
import { db } from "../../common/session.util.js";

@Injectable()
export class ListService {
  async get(input: { listPublicId: string; userId: string }) {
    const list = await assertFound(
      listRepo.getByPublicId(db, input.listPublicId),
      `List with public ID ${input.listPublicId} not found`,
    );

    await assertPermission(db, input.userId, list.workspaceId, "list:view");
    await assertBoardAccess(db, input.userId, {
      id: list.boardId,
      workspaceId: list.workspaceId,
      type: list.boardType,
    });

    return {
      publicId: list.publicId,
      name: list.name,
      colour: isListColour(list.colour) ? list.colour : null,
      showCardId: list.showCardId,
      showDone: list.showDone,
      boardPublicId: list.boardPublicId,
    };
  }

  async create(input: { name: string; boardPublicId: string; userId: string }) {
    const board = await assertFound(
      boardRepo.getWorkspaceAndBoardIdByBoardPublicId(db, input.boardPublicId),
      `Board with public ID ${input.boardPublicId} not found`,
    );

    await assertPermission(db, input.userId, board.workspaceId, "list:create");
    await assertBoardAccess(db, input.userId, board);
    assertOrdinaryBoard(board);

    const list = await listRepo.create(db, {
      name: input.name,
      createdBy: input.userId,
      boardId: board.id,
    });

    publishBoardChange(board.id);

    return this.get({ listPublicId: list.publicId, userId: input.userId });
  }

  async delete(input: { listPublicId: string; userId: string }) {
    const list = await assertFound(
      listRepo.getWorkspaceAndListIdByListPublicId(db, input.listPublicId),
      `List with public ID ${input.listPublicId} not found`,
    );

    await assertCanDelete(
      db,
      input.userId,
      list.workspaceId,
      "list:delete",
      list.createdBy,
    );
    // Fork change: deleting a list deletes its cards.
    await assertContainedDeletesNotRevoked(db, input.userId, list.workspaceId, [
      "card:delete",
    ]);
    await assertBoardAccess(db, input.userId, {
      id: list.boardId,
      workspaceId: list.workspaceId,
      type: list.boardType,
    });

    const deletedAt = new Date();

    await listRepo.softDeleteById(db, {
      listId: list.id,
      deletedAt,
      deletedBy: input.userId,
    });

    const deletedCards = await cardRepo.softDeleteAllByListIds(db, {
      listIds: [list.id],
      deletedAt,
      deletedBy: input.userId,
      keepArchived: true,
    });

    const activities = deletedCards.map((card) => ({
      type: "card.deleted" as const,
      createdBy: input.userId,
      cardId: card.id,
    }));

    if (activities.length) await activityRepo.bulkCreate(db, activities);

    publishBoardChange(list.boardId);

    return { success: true };
  }

  async update(input: {
    listPublicId: string;
    userId: string;
    name?: string;
    colour?: ListColour | null;
    showCardId?: boolean;
    showDone?: boolean;
    index?: number;
    afterListPublicId?: string;
    beforeListPublicId?: string;
  }) {
    const list = await assertFound(
      listRepo.getWorkspaceAndListIdByListPublicId(db, input.listPublicId),
      `List with public ID ${input.listPublicId} not found`,
    );

    await assertCanEdit(
      db,
      input.userId,
      list.workspaceId,
      "list:edit",
      list.createdBy,
    );
    await assertBoardAccess(db, input.userId, {
      id: list.boardId,
      workspaceId: list.workspaceId,
      type: list.boardType,
    });

    const slot = await resolveSlot(
      {
        index: input.index,
        after: input.afterListPublicId,
        before: input.beforeListPublicId,
      },
      {
        after: "afterListPublicId",
        before: "beforeListPublicId",
        sibling: "list on the same board",
      },
      async (publicId) => {
        const anchor = await listRepo.getByPublicId(db, publicId);
        return anchor?.boardId === list.boardId && anchor.id !== list.id
          ? anchor.id
          : undefined;
      },
    );

    let result: { name: string; publicId: string } | undefined;

    if (
      input.name ||
      input.colour !== undefined ||
      input.showCardId !== undefined ||
      input.showDone !== undefined
    ) {
      result = await listRepo.update(
        db,
        {
          ...(input.name && { name: input.name }),
          colour: input.colour,
          showCardId: input.showCardId,
          showDone: input.showDone,
        },
        { listPublicId: input.listPublicId },
      );
    }

    if (slot) result = await listRepo.reorder(db, { listId: list.id, slot });

    if (!result)
      throw new InternalServerErrorException("Failed to update list");

    publishBoardChange(list.boardId);

    return this.get(input);
  }
}
