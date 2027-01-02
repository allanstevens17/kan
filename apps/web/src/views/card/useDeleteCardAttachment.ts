import { t } from "@lingui/core/macro";

import { useDeleteAttachment } from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

/** Takes a file off a card, right away on screen. */
export function useDeleteCardAttachment(cardPublicId: string) {
  const { showPopup } = usePopup();
  const cardCache = useCardCache();

  return useDeleteAttachment({
    mutation: {
      onMutate: async (args) => {
        await cardCache.byId.cancel({ cardPublicId });
        const currentState = cardCache.byId.getData({ cardPublicId });

        cardCache.byId.setData({ cardPublicId }, (oldCard) => {
          if (!oldCard) return oldCard;
          const updatedAttachments = oldCard.attachments.filter(
            (attachment) => attachment.publicId !== args.attachmentPublicId,
          );
          return {
            ...oldCard,
            attachments: updatedAttachments,
            cover:
              oldCard.cover?.attachmentPublicId === args.attachmentPublicId
                ? null
                : oldCard.cover,
          };
        });

        return { previousState: currentState };
      },
      onError: (_error, _args, context) => {
        cardCache.byId.setData({ cardPublicId }, context?.previousState);
        showPopup({
          header: t`Unable to delete attachment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });
}
