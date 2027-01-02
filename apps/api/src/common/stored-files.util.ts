import { createLogger } from "@kan/logger";
import { deleteObject } from "@kan/shared/utils";

const log = createLogger("stored-files");

export const getBucket = () => process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;

export const sanitizeFilename = (filename: string) =>
  filename.replace(/[^a-zA-Z0-9._-]/g, "_").substring(0, 200);

/** Fork addition. Takes files out of the store, once nothing points at them. */
export const deleteStored = async (s3Keys: string[]) => {
  const bucket = getBucket();
  if (!bucket) return;
  await Promise.all(
    s3Keys.map((s3Key) =>
      deleteObject(bucket, s3Key).catch((err: unknown) =>
        log.error({ err, s3Key }, "Failed to delete a file"),
      ),
    ),
  );
};
