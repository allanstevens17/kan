import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import { HiOutlineGlobeAlt } from "react-icons/hi2";

import { useUpdateBoard } from "@kan/api-client/hooks";

import Button from "~/components/Button";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import { Tooltip } from "~/components/Tooltip";
import { usePermissions } from "~/hooks/usePermissions";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

interface QueryParams {
  boardPublicId: string;
  members: string[];
  labels: string[];
  lists: string[];
}

/** Fork change: only there while a board is public. Making one so is in the board's menu. */
const VisibilityButton = ({
  visibility,
  boardPublicId,
  queryParams,
  isLoading,
  isAdmin,
}: {
  visibility: "public" | "private";
  boardPublicId: string;
  boardSlug: string;
  queryParams: QueryParams;
  isLoading: boolean;
  isAdmin: boolean;
}) => {
  const { showPopup } = usePopup();
  const { canEditBoard } = usePermissions();
  const boardCache = useBoardCache();
  const [stateVisibility, setStateVisibility] = useState<"public" | "private">(
    visibility,
  );

  useEffect(() => {
    setStateVisibility(visibility);
  }, [visibility]);

  const isPublic = stateVisibility === "public";

  const updateBoardVisibility = useUpdateBoard({
    mutation: {
      onSuccess: () => {
        showPopup({
          header: t`Board visibility updated`,
          message: t`The visibility of your board has been set to ${isPublic ? "public" : "private"}.`,
          icon: "success",
        });
      },
      onError: () => {
        showPopup({
          header: t`Unable to update board visibility`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await boardCache.invalidate(queryParams.boardPublicId);
      },
    },
  });

  const canEdit = canEditBoard || isAdmin;

  if (visibility !== "public") return null;

  return (
    <div className="relative">
      <Tooltip
        content={
          !canEdit && !isLoading ? t`You don't have permission` : undefined
        }
      >
        <CheckboxDropdown
          items={[
            {
              key: "public",
              value: t`Public`,
              selected: isPublic,
            },
            {
              key: "private",
              value: t`Private`,
              selected: !isPublic,
            },
          ]}
          handleSelect={(_g, i) => {
            if (!canEdit) return;
            setStateVisibility(isPublic ? "private" : "public");
            updateBoardVisibility.mutate({
              boardPublicId,
              data: { visibility: i.key as "public" | "private" },
            });
          }}
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={isLoading || !canEdit}
          >
            <span className="flex items-center gap-2">
              <HiOutlineGlobeAlt className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline @max-[800px]/board-header:sr-only">{t`Public`}</span>
            </span>
          </Button>
        </CheckboxDropdown>
      </Tooltip>
    </div>
  );
};

export default VisibilityButton;
