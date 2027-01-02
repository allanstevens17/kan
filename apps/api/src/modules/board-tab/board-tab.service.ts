import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { AgentTool } from "@kan/db/schema";
import { currentAgent } from "@kan/db/agent-context";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardTabRepo from "@kan/db/repository/boardTab.repo";
import * as agentNoteRepo from "@kan/db/repository/pageAgentNote.repo";
import * as pageAttachmentRepo from "@kan/db/repository/pageAttachment.repo";
import * as pageUpkeepRepo from "@kan/db/repository/pageUpkeep.repo";
import * as questionRepo from "@kan/db/repository/question.repo";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import { assertNoNewPausedMentions } from "@kan/server/utils/mention-permissions";
import { sendPageMentionEmails } from "@kan/server/utils/notifications";
import {
  assertBoardAccess,
  assertCanDelete,
  assertCanEdit,
  assertContainedDeletesNotRevoked,
  assertNotRevoked,
  assertPermission,
} from "@kan/server/utils/permissions";
import { questionIdsIn, withoutQuestions } from "@kan/shared/questions";
import {
  widgetFilesIn,
  widgetProblems,
  widgetsIn,
  withoutWidgets,
  withWidgetChange,
} from "@kan/shared/widgets";

import { assertFound } from "../../common/assert-found.util.js";
import { assertOrdinaryBoard } from "../../common/ordinary-board.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { deleteStored } from "../../common/stored-files.util.js";
import { toAgentNote } from "../page-agent-note/agent-note.util.js";
import { toUpkeep } from "../page-upkeep/upkeep.util.js";
import { MAX_PAGE_LENGTH } from "./dto/board-tab.dto.js";

const VERSIONS_SHOWN = 100;
const EXCERPT_LENGTH = 160;
const CHANGE_TRIES = 5;

const pageChanged = () =>
  new ConflictException({
    code: "page_changed",
    message:
      "Someone changed this page since you read it. Nothing was saved. Read it again and make your change on the new version.",
  });

export const noParent = () =>
  new NotFoundException("The page to put it under wasn't found");

/** The start of a page as plain words, to tell pages apart by. */
const toExcerpt = (markdown: string) =>
  withoutWidgets(withoutQuestions(markdown))
    .slice(0, EXCERPT_LENGTH * 5)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[\s|:-]+$/gm, "")
    .replace(/^\s*(?:#{1,6}|>|[-*+](?: \[[ xX]\])?|\d+\.)\s+/gm, "")
    .replace(/[*_~`|\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, EXCERPT_LENGTH);

interface StoredVersion {
  publicId: string;
  savedAt: Date;
  author: { name: string | null } | null;
  agentConnection: {
    tool: AgentTool;
    agent: { name: string | null };
  } | null;
}

const toVersion = ({
  publicId,
  savedAt,
  author,
  agentConnection: by,
}: StoredVersion) => ({
  publicId,
  savedAt: savedAt.toISOString(),
  savedBy: author && {
    name: author.name,
    agent: by ? { name: by.agent.name, tool: by.tool } : null,
  },
});

type StoredComment = Awaited<
  ReturnType<typeof boardTabRepo.getComments>
>[number];

const toComment = async (
  {
    publicId,
    comment,
    createdAt,
    updatedAt,
    author,
    agentConnection: by,
  }: StoredComment,
  resolveAvatarUrl: ReturnType<typeof createAvatarUrlResolver>,
) => ({
  publicId,
  comment,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt?.toISOString() ?? null,
  createdBy: author && {
    ...author,
    image: author.image && (await resolveAvatarUrl(author.image)),
  },
  agent: by && {
    name: by.agent.name,
    tool: by.tool,
    image: by.agent.image && (await resolveAvatarUrl(by.agent.image)),
  },
});

/**
 * Fork addition. Whoever can edit a board can change its tabs, and whoever can
 * edit cards can write on its pages. Everyone else on the board can read them.
 */
@Injectable()
export class BoardTabService {
  private async board(boardPublicId: string, userId: string) {
    const board = await assertFound(
      boardRepo
        .getWorkspaceAndBoardIdByBoardPublicId(db, boardPublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      `Board with public ID ${boardPublicId} not found`,
    );
    await assertPermission(db, userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, userId, board);
    return board;
  }

  private async editableBoard(boardPublicId: string, userId: string) {
    const board = await this.board(boardPublicId, userId);
    await assertCanEdit(
      db,
      userId,
      board.workspaceId,
      "board:edit",
      board.createdBy ?? null,
    );
    return board;
  }

  /** A page with text, for someone who may do this on its board. */
  async page(
    pagePublicId: string,
    userId: string,
    permission: "board:view" | "card:edit" | "comment:view" | "comment:create",
  ) {
    const page = await assertFound(
      boardTabRepo.getPage(db, pagePublicId),
      `Page with public ID ${pagePublicId} not found`,
    );
    // Everyone can write in their own For you area, whatever they may do on
    // boards. On those this is null, and only the permission counts.
    await assertCanEdit(
      db,
      userId,
      page.board.workspaceId,
      permission,
      page.board.forYouUserId,
    );
    await assertBoardAccess(db, userId, page.board);
    return page;
  }

  private assertHasTree(
    board: boardTabRepo.TabsOwner,
    parentPage?: string | null,
  ) {
    if (parentPage && !board.isPagesArea)
      throw new BadRequestException(
        "Only pages in a workspace's Pages area can be under another page",
      );
  }

  private async list(board: boardTabRepo.TabsOwner) {
    return { results: await boardTabRepo.getByBoard(db, board) };
  }

  async getTabs(input: { boardPublicId: string; userId: string }) {
    const board = await this.board(input.boardPublicId, input.userId);
    return this.list(board);
  }

  async getRemovedTabs(input: { boardPublicId: string; userId: string }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    const removed = await boardTabRepo.getRemoved(db, board.id);
    return {
      results: removed.map(({ content, file, ...tab }) => ({
        ...tab,
        excerpt: file ?? toExcerpt(content),
        removedAt: tab.removedAt.toISOString(),
      })),
    };
  }

  async createPage(input: {
    boardPublicId: string;
    name: string;
    shortName?: string | null;
    content?: string;
    copyOf?: string;
    parentPage?: string | null;
    userId: string;
  }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    this.assertHasTree(board, input.parentPage);
    if (input.copyOf && input.parentPage !== undefined)
      throw new BadRequestException(
        "A copy goes next to its page. Leave out parentPage",
      );
    if (currentAgent()) await this.assertWidgetsWork(input.content ?? "");
    const made = await boardTabRepo.createPage(db, {
      board,
      name: input.name,
      shortName: input.shortName,
      content: input.content ?? "",
      copyOf: input.copyOf,
      parent: input.parentPage,
      createdBy: input.userId,
    });
    if (made === "no-source")
      throw new NotFoundException("Page to copy not found");
    if (made === "no-parent") throw noParent();
    publishBoardChange(board.id);
    return this.getPage({ pagePublicId: made.publicId, userId: input.userId });
  }

  async updateTab(input: {
    boardPublicId: string;
    tab: string;
    name?: string;
    shortName?: string | null;
    isPublic?: boolean;
    isDefault?: true;
    isNarrow?: boolean;
    index?: number;
    afterTab?: string;
    beforeTab?: string;
    parentPage?: string | null;
    userId: string;
  }) {
    const { index, afterTab, beforeTab, parentPage } = input;
    const places = [index, afterTab, beforeTab].filter((v) => v !== undefined);
    if (places.length > 1)
      throw new BadRequestException(
        "Pass only one of index, afterTab or beforeTab",
      );
    if (parentPage !== undefined && (afterTab ?? beforeTab))
      throw new BadRequestException(
        "Next to another page it is under the same one. Leave out parentPage",
      );
    if (
      !places.length &&
      parentPage === undefined &&
      [
        input.name,
        input.shortName,
        input.isPublic,
        input.isDefault,
        input.isNarrow,
      ].every((value) => value === undefined)
    )
      throw new BadRequestException("Nothing to change");

    const board = await this.editableBoard(input.boardPublicId, input.userId);
    this.assertHasTree(board, parentPage);
    if (input.isDefault && board.isPagesArea)
      throw new BadRequestException(
        "Pages opens on its first page. Move this one to the top instead",
      );
    if (input.name !== undefined && input.tab === "tasks")
      throw new BadRequestException("My tasks can't be renamed");
    if (input.isNarrow !== undefined && boardTabRepo.isView(input.tab))
      throw new BadRequestException("Only a page has a width");
    if (
      input.shortName !== undefined &&
      (boardTabRepo.isView(input.tab) ||
        (await boardTabRepo.isFile(db, board.id, input.tab)))
    )
      throw new BadRequestException(
        "Only a page has a short name. Change the name of this tab instead",
      );
    if (input.isPublic) {
      assertOrdinaryBoard(board);
      if (boardTabRepo.isView(input.tab))
        throw new BadRequestException("Only a page can be shown to visitors");
      if (await boardTabRepo.isFile(db, board.id, input.tab))
        throw new BadRequestException(
          "A file from GitHub can't be shown to visitors",
        );
      // Like publishing a board, this lets outsiders in.
      await assertNotRevoked(
        db,
        input.userId,
        board.workspaceId,
        "member:invite",
      );
    }

    const result = await boardTabRepo.update(db, {
      board,
      key: input.tab,
      name: input.name,
      shortName: input.shortName,
      isPublic: input.isPublic,
      isDefault: input.isDefault,
      isNarrow: input.isNarrow,
      place:
        places.length || parentPage !== undefined
          ? { index, after: afterTab, before: beforeTab, parent: parentPage }
          : undefined,
      updatedBy: input.userId,
    });
    if (result === "missing") throw new NotFoundException("Tab not found");
    if (result === "no-parent") throw noParent();
    if (result === "inside-itself")
      throw new BadRequestException(
        "A page can't go under itself or a page that is under it",
      );
    if (result === "no-anchor")
      throw new BadRequestException(
        `${afterTab ?? beforeTab} must be another tab on the same board`,
      );
    publishBoardChange(board.id);
    return this.list(board);
  }

  async removeTab(input: {
    boardPublicId: string;
    tab: string;
    userId: string;
  }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    if (boardTabRepo.isView(input.tab))
      throw new BadRequestException("Only a page can be removed");
    const isRemoved = await boardTabRepo.remove(db, {
      board,
      key: input.tab,
      deletedBy: input.userId,
    });
    if (!isRemoved) throw new NotFoundException("Tab not found");
    publishBoardChange(board.id);
    return this.list(board);
  }

  async restoreTab(input: {
    boardPublicId: string;
    tab: string;
    userId: string;
  }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    const isRestored = await boardTabRepo.restore(db, {
      board,
      key: input.tab,
      restoredBy: input.userId,
    });
    if (!isRestored) throw new NotFoundException("Tab not found");
    publishBoardChange(board.id);
    return this.list(board);
  }

  async deleteRemovedPage(input: {
    boardPublicId: string;
    pagePublicId: string;
    userId: string;
  }) {
    const board = await this.board(input.boardPublicId, input.userId);
    await assertCanDelete(
      db,
      input.userId,
      board.workspaceId,
      "board:delete",
      board.createdBy ?? null,
    );
    const page = { boardId: board.id, pagePublicId: input.pagePublicId };
    // Whoever may not delete files can't do it by way of their page either.
    if (await boardTabRepo.hasRemovedFiles(db, page))
      await assertContainedDeletesNotRevoked(
        db,
        input.userId,
        board.workspaceId,
        ["card:delete"],
      );
    const s3Keys = await boardTabRepo.deleteRemoved(db, page);
    if (!s3Keys) throw new NotFoundException("Removed page not found");
    await deleteStored(s3Keys);
    publishBoardChange(board.id);
  }

  async getPage(input: { pagePublicId: string; userId: string }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    const agentNotes = await agentNoteRepo.getByTabId(db, page.id);
    const upkeep = await pageUpkeepRepo.getByTabId(db, page.id);
    return {
      publicId: page.publicId,
      name: page.name ?? "",
      isPublic: page.isPublic,
      isNarrow: page.isNarrow,
      commentCount: await boardTabRepo.countComments(db, page.id),
      attachmentCount: await pageAttachmentRepo.count(db, page.id),
      content: page.version?.content ?? "",
      agentNotes: agentNotes.map((note) => toAgentNote(note, input.userId)),
      upkeep: upkeep ? toUpkeep(upkeep, input.userId) : null,
      version: page.version && toVersion(page.version),
      board: {
        publicId: page.board.publicId,
        name: page.board.name,
        isPagesArea: page.board.isPagesArea,
      },
    };
  }

  /**
   * People see what they take off a page. An agent that writes it anew could
   * lose a question without noticing, and nobody would ever answer it.
   */
  private async assertQuestionsStay(
    page: Awaited<ReturnType<BoardTabService["page"]>>,
    content: string,
  ) {
    const kept = questionIdsIn(content);
    const missing = questionIdsIn(page.version?.content ?? "").filter(
      (publicId) => !kept.includes(publicId),
    );
    if (!missing.length) return;
    const unsettled = await questionRepo.getUnsettled(db, page.id, missing);
    if (unsettled.length)
      throw new BadRequestException(
        `Nothing was saved, because your text leaves out a question that isn't answered yet: ${unsettled
          .map(({ publicId, title }) => `"${title}" (${publicId})`)
          .join(
            ", ",
          )}. Keep its \`\`\`question block where it was, or withdraw it first if it is yours.`,
      );
  }

  /**
   * An agent is told what is wrong with a widget before it is on the page. What
   * was there already isn't its fault.
   */
  private async assertWidgetsWork(
    content: string,
    page?: Awaited<ReturnType<BoardTabService["page"]>>,
  ) {
    const before = page?.version?.content ?? "";
    const problems = widgetProblems(content, before);
    const shownBefore = widgetFilesIn(before);
    const files = widgetFilesIn(content).filter(
      (file) => !shownBefore.includes(file),
    );
    if (files.length && !page)
      problems.push(
        "A new page has no files yet. Make the page first, upload the files to it, then save it with the widgets that show them",
      );
    else if (files.length && page) {
      const there = await pageAttachmentRepo.getOnPage(db, {
        tabId: page.id,
        publicIds: files,
      });
      const missing = files.filter(
        (file) => !there.some(({ publicId }) => publicId === file),
      );
      if (missing.length)
        problems.push(
          `There is no file ${missing.join(", ")} on this page. Upload it to the page first and use the ID you get`,
        );
    }
    if (problems.length)
      throw new BadRequestException(
        `Nothing was saved. ${problems.join(". ")}.`,
      );
  }

  /** Whatever an agent saves on a page it keeps up is that job done. */
  private async markUpkeepDone(tabId: number) {
    const agent = currentAgent();
    if (agent)
      await pageUpkeepRepo.markDone(db, { tabId, agentId: agent.agentId });
  }

  /** Changes one widget and nothing else, whoever else writes on the page. */
  async changeWidget(input: {
    pagePublicId: string;
    name: string;
    change: Record<string, unknown>;
    userId: string;
  }) {
    const { pagePublicId, name, userId } = input;
    for (let tries = 0; tries < CHANGE_TRIES; tries++) {
      const page = await this.page(pagePublicId, userId, "card:edit");
      const before = page.version?.content ?? "";
      const changed = withWidgetChange(before, name, input.change);
      if (!changed) {
        const names = widgetsIn(before).flatMap((widget) => widget.name ?? []);
        throw new NotFoundException(
          `No widget on this page is called "${name}". ${
            names.length
              ? `There are: ${names.join(", ")}`
              : "None has a name yet. Give it one in the page's text"
          }.`,
        );
      }
      const { markdown: content, problem } = changed;
      if (problem)
        throw new BadRequestException(`Nothing was saved. ${problem}.`);
      if (content.length > MAX_PAGE_LENGTH)
        throw new BadRequestException(
          "Nothing was saved, because the page would be too long. Put an HTML widget in a file, or show fewer values.",
        );
      await this.assertWidgetsWork(content, page);
      const isSaved = await boardTabRepo.saveVersion(db, {
        tabId: page.id,
        content,
        basedOn: page.version?.publicId ?? null,
        isRefresh: true,
        createdBy: userId,
      });
      if (!isSaved) continue;
      await this.markUpkeepDone(page.id);
      publishBoardChange(page.board.id, undefined, page.publicId);
      return { pagePublicId, name };
    }
    throw pageChanged();
  }

  async savePage(input: {
    pagePublicId: string;
    content: string;
    basedOn: string | null;
    keepPrevious?: boolean;
    userId: string;
  }) {
    const page = await this.page(input.pagePublicId, input.userId, "card:edit");
    if (currentAgent()) {
      await this.assertQuestionsStay(page, input.content);
      await this.assertWidgetsWork(input.content, page);
    }
    const isSaved = await boardTabRepo.saveVersion(db, {
      tabId: page.id,
      content: input.content,
      basedOn: input.basedOn,
      keepPrevious: input.keepPrevious,
      createdBy: input.userId,
    });
    if (!isSaved) throw pageChanged();
    await this.markUpkeepDone(page.id);
    publishBoardChange(page.board.id, undefined, page.publicId);
    return this.getPage(input);
  }

  async getPageVersions(input: { pagePublicId: string; userId: string }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    const versions = await boardTabRepo.getVersions(
      db,
      page.id,
      VERSIONS_SHOWN,
    );
    return { results: versions.map(toVersion) };
  }

  private version(tabId: number, versionPublicId: string) {
    return assertFound(
      boardTabRepo.getVersion(db, tabId, versionPublicId),
      "Version not found",
    );
  }

  async getPageVersion(input: {
    pagePublicId: string;
    versionPublicId: string;
    userId: string;
  }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    const version = await this.version(page.id, input.versionPublicId);
    return { ...toVersion(version), content: version.content };
  }

  /** Saves the old text as the newest version, so nothing leaves the history. */
  async restorePageVersion(input: {
    pagePublicId: string;
    versionPublicId: string;
    userId: string;
  }) {
    const page = await this.page(input.pagePublicId, input.userId, "card:edit");
    const version = await this.version(page.id, input.versionPublicId);
    const isAgent = !!currentAgent();
    if (isAgent) await this.assertQuestionsStay(page, version.content);
    const isSaved = await boardTabRepo.saveVersion(db, {
      tabId: page.id,
      content: version.content,
      // What was checked has to be what it replaces.
      basedOn: isAgent ? (page.version?.publicId ?? null) : undefined,
      keepPrevious: true,
      createdBy: input.userId,
    });
    if (!isSaved) throw pageChanged();
    publishBoardChange(page.board.id, undefined, page.publicId);
    return this.getPage(input);
  }

  async getComments(input: { pagePublicId: string; userId: string }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "comment:view",
    );
    const resolveAvatarUrl = createAvatarUrlResolver();
    const comments = await boardTabRepo.getComments(db, page.id);
    return {
      results: await Promise.all(
        comments.map((comment) => toComment(comment, resolveAvatarUrl)),
      ),
    };
  }

  private comment(tabId: number, commentPublicId: string) {
    return assertFound(
      boardTabRepo.getComment(db, tabId, commentPublicId),
      "Comment not found",
    );
  }

  async addComment(input: {
    pagePublicId: string;
    comment: string;
    userId: string;
  }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "comment:create",
    );
    await assertNoNewPausedMentions(
      db,
      page.board.workspaceId,
      null,
      input.comment,
    );
    const publicId = await boardTabRepo.addComment(db, {
      tabId: page.id,
      comment: input.comment,
      createdBy: input.userId,
    });
    void sendPageMentionEmails({
      db,
      page,
      previousHtml: null,
      nextHtml: input.comment,
      commenterUserId: input.userId,
    });
    publishBoardChange(page.board.id, undefined, page.publicId);
    return toComment(
      await this.comment(page.id, publicId),
      createAvatarUrlResolver(),
    );
  }

  async updateComment(input: {
    pagePublicId: string;
    commentPublicId: string;
    comment: string;
    userId: string;
  }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "comment:view",
    );
    const existing = await this.comment(page.id, input.commentPublicId);
    await assertCanEdit(
      db,
      input.userId,
      page.board.workspaceId,
      "comment:edit",
      existing.createdBy,
    );
    await assertNoNewPausedMentions(
      db,
      page.board.workspaceId,
      existing.comment,
      input.comment,
    );
    await boardTabRepo.updateComment(db, {
      id: existing.id,
      comment: input.comment,
    });
    void sendPageMentionEmails({
      db,
      page,
      previousHtml: existing.comment,
      nextHtml: input.comment,
      commenterUserId: input.userId,
    });
    publishBoardChange(page.board.id, undefined, page.publicId);
    return toComment(
      await this.comment(page.id, input.commentPublicId),
      createAvatarUrlResolver(),
    );
  }

  async deleteComment(input: {
    pagePublicId: string;
    commentPublicId: string;
    userId: string;
  }) {
    const page = await this.page(
      input.pagePublicId,
      input.userId,
      "comment:view",
    );
    const existing = await this.comment(page.id, input.commentPublicId);
    await assertCanDelete(
      db,
      input.userId,
      page.board.workspaceId,
      "comment:delete",
      existing.createdBy,
    );
    await boardTabRepo.removeComment(db, {
      id: existing.id,
      deletedBy: input.userId,
    });
    publishBoardChange(page.board.id, undefined, page.publicId);
  }
}
