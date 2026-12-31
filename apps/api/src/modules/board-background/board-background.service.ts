// Fork addition: the images and photos a board can be drawn on.
import type { Readable } from "node:stream";
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as backgroundImageRepo from "@kan/db/repository/boardBackgroundImage.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import {
  assertAgentHasWholeWorkspace,
  assertBoardAccess,
  assertCanDelete,
  assertCanEdit,
} from "@kan/server/utils/permissions";
import { starterPhotos } from "@kan/shared/constants";
import {
  generateBackgroundUrl,
  generateUID,
  uploadObject,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { db } from "../../common/session.util.js";
import { isUnsplashEnabled, searchPhotos } from "./unsplash.js";

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

@Injectable()
export class BoardBackgroundService {
  // Choosing a background is editing the board, so looking through the
  // workspace's images needs the same right.
  private async editableBoard(boardPublicId: string, userId: string) {
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      boardPublicId,
    );
    if (!board || board.deletedAt)
      throw new NotFoundException(
        `Board with public ID ${boardPublicId} not found`,
      );

    await assertCanEdit(
      db,
      userId,
      board.workspaceId,
      "board:edit",
      board.createdBy ?? null,
    );
    await assertBoardAccess(db, userId, board);
    // The images are shared by every board, private ones included.
    assertAgentHasWholeWorkspace(userId, board.workspaceId);
    return board;
  }

  async images(input: { boardPublicId: string; userId: string }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    const images = await backgroundImageRepo.getAllByWorkspaceId(
      db,
      board.workspaceId,
    );
    return Promise.all(
      images.map(async (image) => ({
        imagePublicId: image.publicId,
        url: await generateBackgroundUrl(image.s3Key),
      })),
    );
  }

  async upload(input: {
    boardPublicId: string;
    body: Readable;
    contentType: string;
    size: number;
    userId: string;
  }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);

    const extension = extensions[input.contentType];
    if (!extension)
      throw new UnsupportedMediaTypeException("Use a JPEG, PNG or WebP image");

    const bucket = process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;
    if (!bucket)
      throw new InternalServerErrorException("File storage isn't set up");

    const workspace = await assertFound(
      workspaceRepo.getById(db, board.workspaceId),
      "Workspace not found",
    );
    const s3Key = `${workspace.publicId}/backgrounds/${generateUID()}.${extension}`;
    await uploadObject(
      bucket,
      s3Key,
      input.body,
      input.contentType,
      input.size,
    );

    const image = await backgroundImageRepo.create(db, {
      workspaceId: board.workspaceId,
      contentType: input.contentType,
      size: input.size,
      s3Key,
      createdBy: input.userId,
    });
    if (!image)
      throw new InternalServerErrorException("Failed to save the image");

    return {
      imagePublicId: image.publicId,
      url: await generateBackgroundUrl(image.s3Key),
    };
  }

  /**
   * Takes an image out of the workspace's set. The file stays in storage, so
   * boards already using it don't change.
   */
  async removeImage(input: {
    boardPublicId: string;
    imagePublicId: string;
    userId: string;
  }) {
    const board = await this.editableBoard(input.boardPublicId, input.userId);
    const image = await assertFound(
      backgroundImageRepo.getByPublicId(db, {
        publicId: input.imagePublicId,
        workspaceId: board.workspaceId,
      }),
      "Background image not found",
    );
    await assertCanDelete(
      db,
      input.userId,
      board.workspaceId,
      "board:delete",
      image.createdBy,
    );
    await backgroundImageRepo.softDelete(db, image.id);
  }

  async photos(input: { query?: string; page: number }) {
    const searchEnabled = isUnsplashEnabled();
    if (!input.query || !searchEnabled)
      return { results: [...starterPhotos], hasMore: false, searchEnabled };
    return { ...(await searchPhotos(input.query, input.page)), searchEnabled };
  }
}
