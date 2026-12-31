import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { HiMiniPlus } from "react-icons/hi2";

import { addCardAgent, removeCardAgent } from "@kan/api-client/hooks";

import type { getCardAgentOptions } from "./agentOptions";
import AgentAvatar from "~/components/AgentAvatar";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

/** Fork addition: the agents an open card is assigned to. */
export default function AgentSelector({
  cardPublicId,
  agents,
  disabled = false,
}: {
  cardPublicId: string;
  agents: ReturnType<typeof getCardAgentOptions>;
  disabled?: boolean;
}) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const setAgent = useMutation({
    mutationFn: ({ publicId, on }: { publicId: string; on: boolean }) =>
      (on ? addCardAgent : removeCardAgent)(cardPublicId, publicId),
    onMutate: async ({ publicId, on }) => {
      await cardCache.byId.cancel();
      const previousCard = cardCache.byId.getData({ cardPublicId });
      const added = agents.find(({ key }) => key === publicId)?.agent;
      cardCache.byId.setData(
        { cardPublicId },
        (card) =>
          card && {
            ...card,
            agents: [
              ...card.agents.filter((agent) => agent.publicId !== publicId),
              ...(on && added ? [{ ...added, assignedBy: null }] : []),
            ],
          },
      );
      return { previousCard };
    },
    onError: (_error, _input, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update agents`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  const selected = agents.filter((option) => option.selected);

  return (
    <CheckboxDropdown
      items={agents}
      handleSelect={(_, { key }) =>
        setAgent.mutate({
          publicId: key,
          on: !selected.some((option) => option.key === key),
        })
      }
      ariaLabel={t`Agents`}
      disabled={disabled}
      asChild
    >
      <div
        className={`flex h-full w-full items-center rounded-[5px] border border-light-50 py-1 pl-2 text-left text-xs text-neutral-900 dark:border-dark-50 dark:text-dark-1000 ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-light-300 hover:bg-light-200 dark:hover:border-dark-200 dark:hover:bg-dark-100"}`}
      >
        {selected.length ? (
          <>
            <div className="isolate flex shrink-0 -space-x-1">
              {selected.map(({ key, agent }) => (
                <AgentAvatar key={key} agent={agent} />
              ))}
            </div>
            <span className="min-w-0 px-2 wrap-break-word">
              {selected.map(({ value }) => value).join(", ")}
            </span>
          </>
        ) : (
          <>
            <HiMiniPlus size={22} className="pr-2" />
            {t`Add agent`}
          </>
        )}
      </div>
    </CheckboxDropdown>
  );
}
