// Fork addition: turns what the API accepts into what the board row stores,
// and what the row stores into what the API returns.
import { BadRequestException } from "@nestjs/common";

import type { BoardBackground } from "@kan/shared/constants";
import * as backgroundImageRepo from "@kan/db/repository/boardBackgroundImage.repo";
import { starterPhotos } from "@kan/shared/constants";
import { generateBackgroundUrl } from "@kan/shared/utils";

import type { BoardBackgroundInput } from "./dto/board-background.dto.js";
import { db } from "../../common/session.util.js";
import { getPhoto, isUnsplashEnabled, reportPhotoUsed } from "./unsplash.js";

/**
 * Photo details always come from the starter set or from Unsplash itself, so
 * nobody can point a board at an address of their own choosing.
 */
export async function toStoredBackground(
  input: BoardBackgroundInput,
  workspaceId: number,
): Promise<BoardBackground | null> {
  if (!input || input.type === "gradient" || input.type === "colour")
    return input;

  if (input.type === "upload") {
    const image = await backgroundImageRepo.getByPublicId(db, {
      publicId: input.imagePublicId,
      workspaceId,
    });
    if (!image) throw new BadRequestException("Background image not found");
    return {
      type: "upload",
      imagePublicId: image.publicId,
      s3Key: image.s3Key,
    };
  }

  const starter = starterPhotos.find(
    (photo) => photo.photoId === input.photoId,
  );
  if (!starter && !isUnsplashEnabled())
    throw new BadRequestException("Photo not found");

  const photo = starter ?? (await getPhoto(input.photoId));
  reportPhotoUsed(photo.photoId);
  return { type: "photo", ...photo };
}

export async function toBackgroundResponse(
  background: BoardBackground | null | undefined,
) {
  if (!background) return null;
  if (background.type !== "upload") return background;
  return {
    type: "upload" as const,
    imagePublicId: background.imagePublicId,
    url: await generateBackgroundUrl(background.s3Key),
  };
}
