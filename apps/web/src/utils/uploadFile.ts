/**
 * Sends a file to an API upload endpoint as a raw body, with its type and name in headers.
 * The path is relative so the session cookie goes along on every address the site has.
 */
export const uploadFile = (path: string, file: Blob, filename: string) =>
  fetch(`/api/v1${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "x-file-content-type": file.type || "application/octet-stream",
      "x-original-filename": encodeURIComponent(filename),
    },
    body: file,
  });
