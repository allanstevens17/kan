import { useQueryClient } from "@tanstack/react-query";

import {
  getGetPageAttachmentsQueryKey,
  useGetPageAttachments,
} from "@kan/api-client/hooks";

/** Fork addition. The files on a page, and a way to read them again. */
export function usePageAttachments(pagePublicId: string) {
  const queryClient = useQueryClient();
  const { data: attachments = [] } = useGetPageAttachments(pagePublicId, {
    query: { select: (res) => res.data.results },
  });
  return {
    attachments,
    reload: () =>
      queryClient.invalidateQueries({
        queryKey: getGetPageAttachmentsQueryKey(pagePublicId),
      }),
  };
}
