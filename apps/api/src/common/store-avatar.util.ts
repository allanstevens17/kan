import type { Readable } from "node:stream";
import {
  BadRequestException,
  InternalServerErrorException,
  PayloadTooLargeException,
} from "@nestjs/common";

import { uploadObject } from "@kan/shared/utils";

const AVATAR_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const maxAvatarBytes = () =>
  Number.parseInt(process.env.S3_AVATAR_UPLOAD_LIMIT ?? "2097152", 10);

/** Saves a profile picture and returns its key. */
export async function storeAvatar(input: {
  folder: string;
  body: Readable;
  filename: string;
  contentType: string;
  maxBytes: number;
}) {
  if (!AVATAR_CONTENT_TYPES.includes(input.contentType))
    throw new BadRequestException("Invalid content type");

  const bucket = process.env.NEXT_PUBLIC_AVATAR_BUCKET_NAME;
  if (!bucket)
    throw new InternalServerErrorException("Avatar bucket not configured");

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of input.body as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > input.maxBytes)
      throw new PayloadTooLargeException("File too large");
    chunks.push(chunk);
  }

  const filename = input.filename
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .substring(0, 200);
  const key = `${input.folder}/${filename}`;

  await uploadObject(
    bucket,
    key,
    Buffer.concat(chunks),
    input.contentType,
    size,
  );
  return key;
}
