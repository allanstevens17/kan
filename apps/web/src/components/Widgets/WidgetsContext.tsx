import type { ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";

import { useGetPageAttachments } from "@kan/api-client/hooks";

interface PageFile {
  publicId: string;
  url: string | null;
  downloadUrl: string | null;
  originalFilename: string;
  contentType: string;
}

/** False when it isn't on the page anymore as it was. */
export type SaveWidget = (changed: string) => boolean;

interface WidgetsOnPage {
  pagePublicId: string;
  /** Undefined until they are loaded. */
  files?: PageFile[];
  /** Opens the form to change one. Not there without the right to. */
  onEdit?: (source: string, save: SaveWidget) => void;
}

const WidgetsContext = createContext<WidgetsOnPage | null>(null);

/** Fork addition. The page and its files, for the widgets in its text. */
export function WidgetsProvider({
  pagePublicId,
  onEdit,
  children,
}: Pick<WidgetsOnPage, "pagePublicId" | "onEdit"> & {
  children: ReactNode;
}) {
  const { data: files } = useGetPageAttachments(pagePublicId, {
    query: { select: (res) => res.data.results },
  });
  const value = useMemo(
    () => ({ pagePublicId, files, onEdit }),
    [pagePublicId, files, onEdit],
  );
  return (
    <WidgetsContext.Provider value={value}>{children}</WidgetsContext.Provider>
  );
}

export const useWidgetsPage = () => useContext(WidgetsContext);

/** Where to load what a widget shows: a file on the page, or an address. */
export function useSource({ file, url }: { file?: string; url?: string }) {
  const page = useContext(WidgetsContext);
  if (!file)
    return { src: url ?? null, downloadUrl: null, isLoading: false as const };
  const found = page?.files?.find(({ publicId }) => publicId === file);
  return {
    src: found?.url ?? null,
    downloadUrl: found?.downloadUrl ?? null,
    isLoading: !!page && !page.files,
  };
}
