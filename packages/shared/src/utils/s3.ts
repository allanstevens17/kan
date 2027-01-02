import type { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { env } from "../env";

export function createS3Client() {
  const region =
    process.env.S3_REGION === "" ? undefined : process.env.S3_REGION;
  const credentials =
    process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
      ? {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        }
      : undefined;

  // The SDK throws on an empty region; S3-compatible providers don't need a real one.
  return new S3Client({
    region: region ?? "us-east-1",
    endpoint: process.env.S3_ENDPOINT ?? "",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials,
    // Browser uploads do not carry the SDK-computed optional checksum after the
    // URL has been signed. Requiring checksums only for S3 operations that
    // mandate them also keeps compatible providers such as Garage from
    // rejecting the uploaded body with InvalidDigest.
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
}

export async function generateUploadUrl(
  bucket: string,
  key: string,
  contentType: string,
  expiresIn = 3600,
) {
  const client = createS3Client();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn },
  );
}

const contentDisposition = (filename: string) =>
  `attachment; filename="${filename.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`;

export async function generateDownloadUrl(
  bucket: string,
  key: string,
  expiresIn = 3600,
  downloadFilename?: string,
) {
  const client = createS3Client();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...(downloadFilename !== undefined && {
        ResponseContentDisposition: contentDisposition(downloadFilename),
      }),
    }),
    { expiresIn },
  );
}

const BACKGROUND_URL_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * Fork addition. A board is refetched on every change, and a fresh signature
 * each time would make the browser download its background again. Signing from
 * the start of a six-hour window gives the same URL until the next one; it
 * then stays valid for at least another 18 hours.
 */
export async function generateBackgroundUrl(
  key: string,
  now = Date.now(),
): Promise<string | null> {
  const bucket = process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;
  if (!bucket) return null;

  try {
    return await getSignedUrl(
      createS3Client(),
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseCacheControl: "private, max-age=86400",
      }),
      {
        expiresIn: 24 * 60 * 60,
        signingDate: new Date(now - (now % BACKGROUND_URL_WINDOW_MS)),
      },
    );
  } catch {
    return null;
  }
}

/** Fork addition. The same for a card's cover, which the board shows too. */
export const generateCoverUrl = generateBackgroundUrl;

export async function uploadObject(
  bucket: string,
  key: string,
  body: Buffer | Readable,
  contentType: string,
  contentLength: number,
) {
  await new Upload({
    client: createS3Client(),
    params: {
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: contentLength,
    },
    leavePartsOnError: false,
  }).done();
}

/** Fork addition. */
export async function readObject(bucket: string, key: string) {
  const { Body } = await createS3Client().send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  return Body?.transformToString() ?? "";
}

export async function deleteObject(bucket: string, key: string) {
  const client = createS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

// Full URLs (external providers) pass through; S3 keys get a presigned URL.
export async function generateAvatarUrl(
  imageKey: string | null | undefined,
  expiresIn = 86400,
): Promise<string | null> {
  if (!imageKey) {
    return null;
  }

  if (imageKey.startsWith("http://") || imageKey.startsWith("https://")) {
    return imageKey;
  }

  const bucket = env("NEXT_PUBLIC_AVATAR_BUCKET_NAME");
  if (!bucket) {
    return null;
  }

  try {
    return await generateDownloadUrl(bucket, imageKey, expiresIn);
  } catch {
    return null;
  }
}

export async function generateAttachmentUrl(
  attachmentKey: string | null | undefined,
  expiresIn = 86400,
  downloadFilename?: string,
): Promise<string | null> {
  if (!attachmentKey) {
    return null;
  }

  const bucket = env("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME");
  if (!bucket) {
    return null;
  }

  try {
    return await generateDownloadUrl(
      bucket,
      attachmentKey,
      expiresIn,
      downloadFilename,
    );
  } catch {
    return null;
  }
}
