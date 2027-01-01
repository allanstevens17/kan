import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiOutlineArrowUp } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useAddCardComment, useGetUser } from "@kan/api-client/hooks";

import type { WorkspaceMember } from "~/components/Editor";
import Avatar from "~/components/Avatar";
import Editor from "~/components/Editor";
import LoadingSpinner from "~/components/LoadingSpinner";
import { Tooltip } from "~/components/Tooltip";
import { usePermissions } from "~/hooks/usePermissions";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { getAvatarUrl } from "~/utils/helpers";
import { cardTextClass } from "./styles";

// Unsent comments, so closing a card or opening another doesn't lose one.
const drafts = new Map<string, string>();

const isEmpty = (html: string) => !html.replace(/<[^>]*>|&nbsp;/g, "").trim();

const NewCommentForm = ({
  cardPublicId,
  workspaceMembers,
  onCommentCreated,
}: {
  cardPublicId: string;
  workspaceMembers: WorkspaceMember[];
  onCommentCreated?: (commentPublicId: string) => void;
}) => {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { canCreateComment } = usePermissions();
  // Not from the session: its photo isn't a signed link, so it wouldn't load.
  const { data: user } = useGetUser({
    query: { select: (res) => res.data },
  });
  const [comment, setComment] = useState(() => drafts.get(cardPublicId) ?? "");

  const change = (value: string) => {
    setComment(value);
    if (isEmpty(value)) drafts.delete(cardPublicId);
    else drafts.set(cardPublicId, value);
  };

  const addCommentMutation = useAddCardComment({
    mutation: {
      onSuccess: ({ data }) => {
        change("");
        onCommentCreated?.(data.publicId);
      },
      onError: () => {
        showPopup({
          header: t`Unable to add comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: () => invalidateCard(cardCache, cardPublicId),
    },
  });

  const submit = () => {
    if (isEmpty(comment) || addCommentMutation.isPending) return;
    addCommentMutation.mutate({ cardPublicId, data: { comment } });
  };

  const isMac =
    typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

  const submitTooltip = (
    <div className="flex flex-row items-center gap-2 text-[11px]">
      {t`Submit`}
      <span className="inline-flex items-center justify-center rounded-sm border border-light-400 bg-light-200 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-neutral-900 dark:border-dark-400 dark:bg-dark-200 dark:text-dark-950">
        {isMac ? "⌘" : "Ctrl"}
      </span>
      <span className="inline-flex items-center justify-center rounded-sm border border-light-400 bg-light-200 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-neutral-900 dark:border-dark-400 dark:bg-dark-200 dark:text-dark-950">
        Enter
      </span>
    </div>
  );

  if (!canCreateComment) {
    return null;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex shrink-0 items-start gap-2.5 border-t border-light-300 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-dark-300"
    >
      <span className="mt-2 flex shrink-0">
        <Avatar
          size="sm"
          name={user?.name ?? ""}
          email={user?.email ?? ""}
          imageUrl={getAvatarUrl(user?.image ?? null) || undefined}
        />
      </span>
      <div className="flex min-w-0 flex-1 items-end gap-2 rounded-lg border border-light-600 bg-white py-1 pr-1 pl-3 focus-within:border-light-800 dark:border-dark-600 dark:bg-dark-100 dark:focus-within:border-dark-800">
        <div
          className={twMerge(
            cardTextClass,
            "max-h-48 min-w-0 flex-1 self-center overflow-y-auto py-1",
          )}
        >
          <Editor
            content={comment}
            onChange={change}
            onSubmit={submit}
            workspaceMembers={workspaceMembers}
            enableYouTubeEmbed={false}
            placeholder={t`Add comment...`}
            disableHeadings={true}
          />
        </div>
        <Tooltip content={submitTooltip} placement="top">
          <button
            type="submit"
            aria-label={t`Submit comment`}
            disabled={addCommentMutation.isPending || isEmpty(comment)}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-light-1000 text-light-50 disabled:bg-light-300 disabled:text-light-900 dark:bg-dark-1000 dark:text-dark-50 dark:disabled:bg-dark-300 dark:disabled:text-dark-900"
          >
            {addCommentMutation.isPending ? (
              <LoadingSpinner size="sm" />
            ) : (
              <HiOutlineArrowUp />
            )}
          </button>
        </Tooltip>
      </div>
    </form>
  );
};

export default NewCommentForm;
