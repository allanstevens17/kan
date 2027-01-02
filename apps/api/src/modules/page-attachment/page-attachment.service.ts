import type { Readable } from "node:stream";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";

import * as pageAttachmentRepo from "@kan/db/repository/pageAttachment.repo";
import * as questionRepo from "@kan/db/repository/question.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { assertCanDelete, assertCanEdit } from "@kan/server/utils/permissions";
import {
  generateAttachmentUrl,
  generateCoverUrl,
  generateUID,
  readObject,
  uploadObject,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import {
  deleteStored,
  getBucket,
  sanitizeFilename,
} from "../../common/stored-files.util.js";
import { BoardTabService } from "../board-tab/board-tab.service.js";

const MAX_NAME_LENGTH = 255;
const MAX_TYPE_LENGTH = 100;
const MAX_TEXT_BYTES = 5 * 1024 * 1024;

interface NewFile {
  body: Readable;
  filename: string;
  contentType: string;
  size: number;
}

type Page = Awaited<ReturnType<BoardTabService["page"]>>;
type Stored = Awaited<ReturnType<typeof pageAttachmentRepo.getByTabId>>[number];

const isAllowed = (check: Promise<void>) =>
  check.then(
    () => true,
    (error) => {
      if (error instanceof ForbiddenException) return false;
      throw error;
    },
  );

/**
 * Fork addition. Files on a page. Whoever can write on a page can add one, and
 * whoever is asked something there can add one to their answer. A file that
 * comes with an answer is on the page like any other.
 */
@Injectable()
export class PageAttachmentService {
  constructor(private readonly boardTabService: BoardTabService) {}

  /** Whether they may delete their own there, and those of others. */
  private async rights(page: Page, userId: string) {
    const { workspaceId, forYouUserId } = page.board;
    const may = (createdBy: string | null) =>
      isAllowed(
        assertCanDelete(db, userId, workspaceId, "card:delete", createdBy),
      );
    const canEdit = await isAllowed(
      assertCanEdit(db, userId, workspaceId, "card:edit", forYouUserId),
    );
    return {
      own: canEdit && (await may(userId)),
      others: canEdit && (await may(null)),
    };
  }

  private async present(
    {
      createdBy,
      createdAt,
      s3Key,
      author,
      agentConnection: by,
      ...file
    }: Stored,
    userId: string,
    rights: { own: boolean; others: boolean },
  ) {
    return {
      ...file,
      // The same for hours, so a picture doesn't load again all the time.
      url: await generateCoverUrl(s3Key),
      downloadUrl: await generateAttachmentUrl(
        s3Key,
        undefined,
        file.originalFilename,
      ),
      createdAt: createdAt.toISOString(),
      addedBy: author && {
        name: author.name,
        agent: by && { name: by.agent.name, tool: by.tool },
      },
      canDelete: createdBy === userId ? rights.own : rights.others,
    };
  }

  private async onPage(page: Page, userId: string) {
    const rights = await this.rights(page, userId);
    const stored = await pageAttachmentRepo.getByTabId(db, page.id);
    return Promise.all(
      stored.map((file) => this.present(file, userId, rights)),
    );
  }

  async getForPage(input: { pagePublicId: string; userId: string }) {
    const page = await this.boardTabService.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    return { results: await this.onPage(page, input.userId) };
  }

  /** An agent's own widget, for a frame that can't load it from the store. */
  async getText(input: {
    pagePublicId: string;
    attachmentPublicId: string;
    userId: string;
  }) {
    const page = await this.boardTabService.page(
      input.pagePublicId,
      input.userId,
      "board:view",
    );
    const files = await pageAttachmentRepo.getByTabId(db, page.id);
    const file = await assertFound(
      Promise.resolve(
        files.find(({ publicId }) => publicId === input.attachmentPublicId),
      ),
      "This file isn't on the page",
    );
    if (file.size > MAX_TEXT_BYTES)
      throw new BadRequestException(
        "This file is too large to show. 5 MB is the most",
      );
    if (
      !/^text\/|json|xml/.test(file.contentType) &&
      !/\.html?$/i.test(file.originalFilename)
    )
      throw new BadRequestException("This file isn't text");
    const bucket = getBucket();
    if (!bucket)
      throw new InternalServerErrorException(
        "Attachments bucket not configured",
      );
    return { text: await readObject(bucket, file.s3Key) };
  }

  private async save(page: Page, file: NewFile, userId: string) {
    const bucket = getBucket();
    if (!bucket)
      throw new InternalServerErrorException(
        "Attachments bucket not configured",
      );
    const workspace = await assertFound(
      workspaceRepo.getById(db, page.board.workspaceId),
      "Workspace not found",
    );
    const { body, size } = file;
    const contentType = file.contentType.slice(0, MAX_TYPE_LENGTH);
    const s3Key = `${workspace.publicId}/pages/${page.publicId}/${generateUID()}-${sanitizeFilename(file.filename)}`;
    await uploadObject(bucket, s3Key, body, contentType, size);
    const publicId = await pageAttachmentRepo.create(db, {
      tabId: page.id,
      originalFilename: file.filename.slice(0, MAX_NAME_LENGTH),
      contentType,
      size,
      s3Key,
      createdBy: userId,
    });
    publishBoardChange(page.board.id, undefined, page.publicId);
    return assertFound(
      this.onPage(page, userId).then((files) =>
        files.find((one) => one.publicId === publicId),
      ),
      "Attachment not found",
    );
  }

  async upload(input: NewFile & { pagePublicId: string; userId: string }) {
    const page = await this.boardTabService.page(
      input.pagePublicId,
      input.userId,
      "card:edit",
    );
    return this.save(page, input, input.userId);
  }

  /** For an answer, by whoever is asked. They may have no right to write. */
  async uploadForAnswer(
    input: NewFile & { questionPublicId: string; userId: string },
  ) {
    const { questionPublicId, userId } = input;
    const question = await assertFound(
      questionRepo.getByPublicId(db, questionPublicId),
      `Question with public ID ${questionPublicId} not found`,
    );
    const page = await this.boardTabService.page(
      question.tab.publicId,
      userId,
      "board:view",
    );
    if (
      question.status === "withdrawn" ||
      !question.people.some((person) => person.userId === userId)
    )
      throw new ForbiddenException("This question isn't for you");
    return this.save(page, input, userId);
  }

  /** For good: the file goes from the file store too. */
  async delete(input: { attachmentPublicId: string; userId: string }) {
    const { attachmentPublicId, userId } = input;
    const attachment = await assertFound(
      pageAttachmentRepo.getByPublicId(db, attachmentPublicId),
      `Attachment with public ID ${attachmentPublicId} not found`,
    );
    const page = await this.boardTabService.page(
      attachment.tab.publicId,
      userId,
      "card:edit",
    );
    await assertCanDelete(
      db,
      userId,
      page.board.workspaceId,
      "card:delete",
      attachment.createdBy,
    );
    await pageAttachmentRepo.remove(db, {
      id: attachment.id,
      deletedBy: userId,
    });
    await deleteStored([attachment.s3Key]);
    publishBoardChange(page.board.id, undefined, page.publicId);
    return { success: true };
  }
}
