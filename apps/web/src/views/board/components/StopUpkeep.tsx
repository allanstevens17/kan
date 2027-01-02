import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import { getGetPageQueryKey, useStopUpkeep } from "@kan/api-client/hooks";

import ConfirmDelete from "~/components/ConfirmDelete";
import { usePopup } from "~/providers/popup";

/** Fork addition. Asks before an agent no longer has to update a page. */
export default function StopUpkeep({
  pagePublicId,
  agentName,
}: {
  pagePublicId: string;
  agentName?: string | null;
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const agent = agentName ?? t`An agent`;
  const stop = useStopUpkeep({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Unable to stop the updates`,
          message: t`Please try again.`,
          icon: "error",
        }),
      onSettled: () =>
        queryClient.invalidateQueries({
          queryKey: getGetPageQueryKey(pagePublicId),
        }),
    },
  });
  return (
    <ConfirmDelete
      detail={t`The page stays as it is now. An agent can start again when asked.`}
      confirmLabel={t`Stop`}
      question={t`Stop the updates by ${agent}?`}
      onDelete={() => stop.mutate({ pagePublicId })}
    />
  );
}
