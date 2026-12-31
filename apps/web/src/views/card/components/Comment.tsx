import { t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { HiEllipsisHorizontal, HiPencil, HiTrash } from "react-icons/hi2";
import { TbRobot } from "react-icons/tb";
import { twMerge } from "tailwind-merge";

import { useGetCard, useUpdateCardComment } from "@kan/api-client/hooks";

import type { CardActivities } from "~/utils/cardCache";
import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import Editor from "~/components/Editor";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { actorName } from "~/utils/agents";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { getAvatarUrl } from "~/utils/helpers";
import {
  getMentionableMembers,
  useBoardAssignableMembers,
} from "./memberOptions";
import { cardTextClass } from "./styles";

export const commentElementId = (publicId: string) => `comment-${publicId}`;

interface FormValues {
  comment: string;
}

const Comment = ({
  publicId,
  cardPublicId,
  userId,
  name,
  email,
  image,
  agent,
  isLoading,
  createdAt,
  comment,
  isAuthor,
  isEdited = false,
  isViewOnly = false,
}: {
  publicId: string | undefined;
  cardPublicId: string;
  userId: string | null;
  name: string;
  email: string;
  image: string | null;
  agent?: CardActivities["results"][number]["agent"];
  isLoading: boolean;
  createdAt: string;
  comment: string | undefined;
  isAuthor: boolean;
  isEdited: boolean;
  isViewOnly: boolean;
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { openModal } = useModal();
  const { dateLocale } = useLocalisation();
  const { canEditComment, canDeleteComment } = usePermissions();
  const { handleSubmit, setValue, watch } = useForm<FormValues>({
    defaultValues: {
      comment,
    },
  });

  const { data: cardData } = useGetCard(cardPublicId, {
    query: {
      enabled: !!cardPublicId && cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  const members = useBoardAssignableMembers(cardData?.list.board) ?? [];

  const isPaused = members.some(
    (member) =>
      member.status === "paused" &&
      (userId ? member.user?.id === userId : member.email === email),
  );

  const workspaceMembers = getMentionableMembers(members);

  const updateCommentMutation = useUpdateCardComment({
    mutation: {
      onSuccess: async () => {
        await invalidateCard(cardCache, cardPublicId);
        setIsEditing(false);
      },
      onError: () => {
        showPopup({
          header: t`Unable to update comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  if (!publicId) return null;

  const onSubmit = (data: FormValues) => {
    updateCommentMutation.mutate({
      cardPublicId,
      commentPublicId: publicId,
      data: { comment: data.comment },
    });
  };

  const dropdownItems = [
    ...(isAuthor && canEditComment
      ? [
          {
            label: t`Edit comment`,
            action: () => setIsEditing(true),
            icon: <HiPencil className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(isAuthor || canDeleteComment
      ? [
          {
            label: t`Delete comment`,
            action: () => openModal("DELETE_COMMENT", publicId),
            icon: <HiTrash className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
  ];

  return (
    <div
      id={commentElementId(publicId)}
      className="group relative flex w-full scroll-my-8 gap-2.5 text-light-1000 dark:text-dark-1000"
    >
      <span className="flex h-6 shrink-0">
        {agent ? (
          <Avatar
            size="sm"
            name={actorName(name, agent)}
            email=""
            imageUrl={getAvatarUrl(agent.image) || undefined}
            icon={<TbRobot size={16} aria-hidden />}
            isLoading={isLoading}
          />
        ) : (
          <Avatar
            size="sm"
            name={name}
            email={email}
            imageUrl={getAvatarUrl(image) || undefined}
            isLoading={isLoading}
            paused={isPaused}
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-h-6 items-center justify-between gap-2">
          <p className="min-w-0 text-[13px] leading-5">
            <span className="font-semibold">{`${actorName(name, agent)} `}</span>
            {isPaused && (
              <span className="text-light-900 dark:text-dark-900">
                ({t`Paused`}){" "}
              </span>
            )}
            <span
              className="ml-1 text-xs text-light-900 dark:text-dark-900"
              title={new Date(createdAt).toLocaleString()}
            >
              {formatDistanceToNow(new Date(createdAt), {
                addSuffix: true,
                locale: dateLocale,
              })}
              {isEdited && t` (edited)`}
            </span>
          </p>
          {dropdownItems.length > 0 && !isViewOnly && (
            <div className="shrink-0">
              <Dropdown
                items={dropdownItems}
                ariaLabel={t`Comment options`}
                buttonClassName="h-6"
              >
                <HiEllipsisHorizontal className="h-5 w-5 text-light-900 dark:text-dark-900" />
              </Dropdown>
            </div>
          )}
        </div>
        {!isEditing ? (
          <div className={cardTextClass}>
            <Editor
              content={comment ?? null}
              readOnly={true}
              workspaceMembers={workspaceMembers}
              enableYouTubeEmbed={false}
              disableHeadings={true}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)}>
            <div
              className={twMerge(
                cardTextClass,
                "mt-1 rounded-lg border border-light-600 px-3 py-2 dark:border-dark-600",
              )}
            >
              <Editor
                content={watch("comment")}
                onChange={(value) => setValue("comment", value)}
                workspaceMembers={workspaceMembers}
                enableYouTubeEmbed={false}
                placeholder={t`Add comment...`}
                disableHeadings={true}
              />
            </div>
            <div className="mt-2 flex justify-end space-x-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsEditing(false)}
              >
                {t`Cancel`}
              </Button>
              <Button
                isLoading={updateCommentMutation.isPending}
                type="submit"
                size="sm"
              >
                {t`Save`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default Comment;
