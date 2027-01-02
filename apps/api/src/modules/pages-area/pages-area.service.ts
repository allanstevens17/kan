import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { agentBoardIds } from "@kan/db/agent-context";
import * as boardTabRepo from "@kan/db/repository/boardTab.repo";
import * as pagesAreaRepo from "@kan/db/repository/pagesArea.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";

import { assertFound } from "../../common/assert-found.util.js";
import { canShowGitHubFiles } from "../../common/github-files.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { noParent } from "../board-tab/board-tab.service.js";

/**
 * Fork addition. Every workspace has one place for what people look up: pages,
 * in a tree. Everyone in the workspace can read it. Changing the tree takes the
 * right to edit boards, and writing on a page the right to edit cards, as with
 * the pages of a board. Those go through the same service as a board's.
 */
@Injectable()
export class PagesAreaService {
  /** One that only has some of the boards needs this to be one of them. */
  private async area(workspaceId: number, userId: string) {
    const only = agentBoardIds(userId, workspaceId);
    if (!only) return pagesAreaRepo.openArea(db, workspaceId);
    const area = await pagesAreaRepo.findArea(db, workspaceId);
    if (!area || !only.includes(area.id))
      throw new ForbiddenException(
        "This agent only has some of the boards here, and Pages isn't one of them. Its owner can add it in Settings, under Agents.",
      );
    return area;
  }

  async open(input: { workspacePublicId: string; userId: string }) {
    const workspace = await assertFound(
      workspaceRepo
        .getByPublicId(db, input.workspacePublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      "Workspace not found",
    );
    await assertPermission(db, input.userId, workspace.id, "board:view");
    const area = await this.area(workspace.id, input.userId);
    return {
      boardPublicId: area.publicId,
      results: await boardTabRepo.getByBoard(db, area),
    };
  }

  /** A page on a board or in an area that they can open. */
  private async place(pagePublicId: string, userId: string) {
    const place = await assertFound(
      boardTabRepo.getPlace(db, pagePublicId),
      `Page with public ID ${pagePublicId} not found`,
    );
    await assertPermission(db, userId, place.board.workspaceId, "board:view");
    await assertBoardAccess(db, userId, place.board);
    return place;
  }

  async getPlace(input: { pagePublicId: string; userId: string }) {
    const { board } = await this.place(input.pagePublicId, input.userId);
    return {
      publicId: input.pagePublicId,
      boardPublicId: board.publicId,
      workspacePublicId: board.workspace.publicId,
      isInPages: board.isPagesArea,
    };
  }

  async movePage(input: {
    pagePublicId: string;
    parentPage: string | null;
    userId: string;
  }) {
    const { pagePublicId, parentPage, userId } = input;
    const { board: from, isFile } = await this.place(pagePublicId, userId);
    const { workspaceId } = from;
    if (from.isPagesArea)
      throw new BadRequestException("This page is in Pages already");
    await assertCanEdit(db, userId, workspaceId, "board:edit", from.createdBy);
    // Everyone could read it there, which is up to whose page it is.
    if (from.forYouUserId && from.forYouUserId !== userId)
      throw new ForbiddenException(
        "Only its owner can move a page out of a For you area",
      );
    if (isFile && !(await canShowGitHubFiles(userId, workspaceId)))
      throw new ForbiddenException("Only an admin can show files from GitHub");
    await assertPermission(db, userId, workspaceId, "board:edit");

    const to = await this.area(workspaceId, userId);
    const moved = await boardTabRepo.moveToArea(db, {
      from,
      to,
      key: pagePublicId,
      parent: parentPage,
    });
    if (moved === "no-parent") throw noParent();
    if (moved === "missing") throw new NotFoundException("Page not found");
    publishBoardChange(from.id);
    publishBoardChange(to.id);
    return this.getPlace(input);
  }
}
