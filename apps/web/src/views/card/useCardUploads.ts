import { useUploads } from "~/hooks/useUploads";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

/** Attaches files to a card, one after the other. */
export function useCardUploads(cardPublicId: string) {
  const cardCache = useCardCache();
  return useUploads(
    `/cards/${encodeURIComponent(cardPublicId)}/attachments`,
    () => invalidateCard(cardCache, cardPublicId),
  );
}
