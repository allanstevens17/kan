import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";

import {
  addCardAgent,
  addCardLabel,
  addCardMember,
  removeCardAgent,
  removeCardLabel,
  removeCardMember,
} from "@kan/api-client/hooks";

import type { CardDetail } from "~/utils/cardCache";
import type { UpdateCardInput } from "~/utils/cardMutations";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";

/**
 * Changes to an open card. Each shows at once, on the card and on a board
 * beside it, and is taken back if it can't be saved.
 */
export function useCardFields(cardPublicId: string) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const inFlight = useRef(0);

  const options = <T>(change: (card: CardDetail, input: T) => CardDetail) => ({
    onMutate: async (input: T) => {
      inFlight.current++;
      await cardCache.byId.cancel({ cardPublicId });
      const previous = cardCache.byId.getData({ cardPublicId });
      cardCache.byId.setData(
        { cardPublicId },
        (card) => card && change(card, input),
      );
      return { previous };
    },
    onError: (
      _error: Error,
      _input: T,
      context?: { previous?: CardDetail },
    ) => {
      cardCache.byId.setData({ cardPublicId }, context?.previous);
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      // A refetch while another change is in flight would undo it on screen.
      if (--inFlight.current > 0) return;
      await Promise.all([
        invalidateCard(cardCache, cardPublicId),
        boardCache.invalidate(),
      ]);
    },
  });

  const update = useMutation({
    mutationFn: (input: Omit<UpdateCardInput, "cardPublicId">) =>
      updateCardFromInput({ cardPublicId, ...input }),
    ...options<Omit<UpdateCardInput, "cardPublicId">>((card, input) => {
      const { title, description, dueDate, completed, listPublicId } = input;
      const { coverAttachmentPublicId } = input;
      const cover =
        coverAttachmentPublicId === undefined
          ? card.cover
          : coverAttachmentPublicId && {
              attachmentPublicId: coverAttachmentPublicId,
              url:
                card.attachments.find(
                  ({ publicId }) => publicId === coverAttachmentPublicId,
                )?.url ?? null,
            };
      const newList = card.list.board.lists.find(
        ({ publicId }) => publicId === listPublicId,
      );
      const next = {
        ...card,
        title: title ?? card.title,
        description: description ?? card.description,
        dueDate:
          dueDate === undefined
            ? card.dueDate
            : (dueDate?.toISOString() ?? null),
        completedAt:
          completed === undefined
            ? card.completedAt
            : completed
              ? new Date().toISOString()
              : null,
        cover: cover || null,
        list: { ...card.list, ...newList },
      };
      boardCache.patchCard(cardPublicId, {
        title: next.title,
        dueDate: next.dueDate,
        completedAt: next.completedAt,
      });
      return next;
    }),
  });

  const setLabel = useMutation({
    mutationFn: ({ publicId, on }: { publicId: string; on: boolean }) =>
      (on ? addCardLabel : removeCardLabel)(cardPublicId, publicId),
    ...options<{ publicId: string; on: boolean }>((card, { publicId, on }) => {
      const label = card.list.board.labels.find(
        (label) => label.publicId === publicId,
      );
      return {
        ...card,
        labels: [
          ...card.labels.filter((other) => other.publicId !== publicId),
          ...(on && label ? [label] : []),
        ],
      };
    }),
  });

  const setMember = useMutation({
    mutationFn: ({
      member,
      on,
    }: {
      member: CardDetail["members"][number];
      on: boolean;
    }) =>
      (on ? addCardMember : removeCardMember)(cardPublicId, member.publicId),
    ...options<{ member: CardDetail["members"][number]; on: boolean }>(
      (card, { member, on }) => ({
        ...card,
        members: [
          ...card.members.filter(
            ({ publicId }) => publicId !== member.publicId,
          ),
          ...(on ? [member] : []),
        ],
      }),
    ),
  });

  const setAgent = useMutation({
    mutationFn: ({
      agent,
      on,
    }: {
      agent: Omit<CardDetail["agents"][number], "assignedBy">;
      on: boolean;
    }) => (on ? addCardAgent : removeCardAgent)(cardPublicId, agent.publicId),
    ...options<{
      agent: Omit<CardDetail["agents"][number], "assignedBy">;
      on: boolean;
    }>((card, { agent, on }) => ({
      ...card,
      agents: [
        ...card.agents.filter(({ publicId }) => publicId !== agent.publicId),
        ...(on ? [{ ...agent, assignedBy: null }] : []),
      ],
    })),
  });

  return { update, setLabel, setMember, setAgent };
}

export type CardFields = ReturnType<typeof useCardFields>;
