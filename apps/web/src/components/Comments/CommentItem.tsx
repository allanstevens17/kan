import { t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { HiEllipsisHorizontal, HiPencil, HiTrash } from "react-icons/hi2";
import { TbRobot } from "react-icons/tb";
import { twMerge } from "tailwind-merge";

import type { CardActivities } from "~/utils/cardCache";
import type { useBoardAssignableMembers } from "~/views/card/components/memberOptions";
import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import Editor from "~/components/Editor";
import { useLocalisation } from "~/hooks/useLocalisation";
import { actorName } from "~/utils/agents";
import { getAvatarUrl } from "~/utils/helpers";
import { getMentionableMembers } from "~/views/card/components/memberOptions";
import { cardTextClass } from "~/views/card/components/styles";

/** A comment on a card or a page. */
export default function CommentItem({
  id,
  userId,
  name,
  email = "",
  image,
  agent,
  isLoading,
  createdAt,
  comment,
  isEdited,
  members,
  onSave,
  isSaving,
  onDelete,
}: {
  id?: string;
  userId: string | null;
  name: string;
  email?: string;
  image: string | null;
  agent?: CardActivities["results"][number]["agent"];
  isLoading?: boolean;
  createdAt: string;
  comment: string | undefined;
  isEdited: boolean;
  /** Who can be mentioned. */
  members: NonNullable<ReturnType<typeof useBoardAssignableMembers>>;
  /** Neither is there without the right to. */
  onSave?: (comment: string) => Promise<unknown>;
  isSaving?: boolean;
  onDelete?: () => void;
}) {
  const { dateLocale } = useLocalisation();
  // What is being written, while it is changed.
  const [draft, setDraft] = useState<string | null>(null);

  const isPaused = members.some(
    (member) =>
      member.status === "paused" &&
      (userId ? member.user?.id === userId : member.email === email),
  );
  const workspaceMembers = getMentionableMembers(members);

  const dropdownItems = [
    ...(onSave
      ? [
          {
            label: t`Edit comment`,
            action: () => setDraft(comment ?? ""),
            icon: <HiPencil />,
          },
        ]
      : []),
    ...(onDelete
      ? [
          {
            label: t`Delete comment`,
            action: onDelete,
            icon: <HiTrash />,
            isDanger: true,
          },
        ]
      : []),
  ];

  return (
    <div
      id={id}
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
          {dropdownItems.length > 0 && (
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
        {draft === null ? (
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
          <form
            onSubmit={(event) => {
              event.preventDefault();
              // A failure is reported by whoever saves it.
              onSave?.(draft).then(
                () => setDraft(null),
                () => undefined,
              );
            }}
          >
            <div
              className={twMerge(
                cardTextClass,
                "mt-1 rounded-lg border border-light-600 px-3 py-2 dark:border-dark-600",
              )}
            >
              <Editor
                content={draft}
                onChange={setDraft}
                workspaceMembers={workspaceMembers}
                enableYouTubeEmbed={false}
                placeholder={t`Add comment...`}
                disableHeadings={true}
              />
            </div>
            <div className="mt-2 flex justify-end space-x-2">
              <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                {t`Cancel`}
              </Button>
              <Button isLoading={isSaving} type="submit" size="sm">
                {t`Save`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
