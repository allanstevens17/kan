import { t } from "@lingui/core/macro";
import { useState } from "react";

import { usePopup } from "~/providers/popup";
import { uploadFile } from "~/utils/uploadFile";

/** Sends files to one place, one after the other. */
export function useUploads(path: string, onUploaded?: () => Promise<unknown>) {
  const { showPopup } = usePopup();
  const [uploading, setUploading] = useState<string[]>([]);

  /** Returns the public IDs of those that made it. */
  const upload = async (files: File[]) => {
    const uploaded: string[] = [];
    const failed: string[] = [];
    setUploading((names) => [...names, ...files.map(({ name }) => name)]);

    for (const file of files) {
      try {
        const response = await uploadFile(path, file, file.name);
        if (!response.ok) throw new Error("Upload failed");
        const { publicId } = (await response.json()) as { publicId: string };
        uploaded.push(publicId);
        await onUploaded?.();
      } catch {
        failed.push(file.name);
      }
      setUploading((names) => {
        const index = names.indexOf(file.name);
        return names.filter((_, other) => other !== index);
      });
    }

    if (failed.length) {
      const names = failed.join(", ");
      showPopup({
        header: t`Upload failed`,
        message: t`These files could not be attached: ${names}`,
        icon: "error",
      });
    }
    return uploaded;
  };

  return { upload, uploading };
}
