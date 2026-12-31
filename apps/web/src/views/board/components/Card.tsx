import type { ReactNode } from "react";
import Image from "next/image";
import { HiOutlinePaperClip } from "react-icons/hi";
import {
  HiBars3BottomLeft,
  HiChatBubbleLeft,
  HiOutlineClock,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { BoardAgent } from "~/utils/agents";
import AgentAvatar from "~/components/AgentAvatar";
import Avatar from "~/components/Avatar";
import Badge from "~/components/Badge";
import CircularProgress from "~/components/CircularProgress";
import DoneCheck from "~/components/DoneCheck";
import LabelIcon from "~/components/LabelIcon";
import { useLocalisation } from "~/hooks/useLocalisation";
import { dueDateClass, formatDueDate } from "~/utils/dueDate";
import { getAvatarUrl } from "~/utils/helpers";

const Card = ({
  title,
  ticketNumber,
  labels,
  members,
  agents = [],
  summary,
  checklists,
  description,
  comments,
  attachments,
  dueDate: dueDateIso,
  isDone = false,
  coverUrl,
  isOpen = false,
  onToggleDone,
}: {
  title: string;
  ticketNumber?: string | null;
  labels: { name: string; colourCode: string | null }[];
  members: {
    publicId: string;
    email?: string;
    status: string;
    user: { name: string | null; email?: string; image: string | null } | null;
    icon?: ReactNode;
  }[];
  // Fork addition: agents it is assigned to, drawn like members.
  agents?: BoardAgent[];
  summary?: {
    hasDescription: boolean;
    attachmentCount: number;
    hasComments: boolean;
    checklistItemCount: number;
    completedChecklistItemCount: number;
  };
  checklists: {
    publicId: string;
    name: string;
    items: {
      publicId: string;
      title: string;
      completed: boolean;
      index: number;
    }[];
  }[];
  description: string | null;
  comments: { publicId: string }[];
  attachments: { publicId: string }[];
  dueDate?: string | null;
  isDone?: boolean;
  coverUrl?: string | null;
  /** Whether it is the card in the panel beside the board. */
  isOpen?: boolean;
  onToggleDone?: () => void;
}) => {
  const { dateLocale } = useLocalisation();
  const dueDate = dueDateIso ? new Date(dueDateIso) : null;
  const cardSummary = summary ?? {
    hasDescription:
      (description?.replace(/<[^>]*>/g, "").trim().length ?? 0) > 0,
    attachmentCount: attachments.length,
    hasComments: comments.length > 0,
    checklistItemCount: checklists.reduce(
      (count, checklist) => count + checklist.items.length,
      0,
    ),
    completedChecklistItemCount: checklists.reduce(
      (count, checklist) =>
        count + checklist.items.filter((item) => item.completed).length,
      0,
    ),
  };
  const progress =
    cardSummary.checklistItemCount > 0
      ? Math.round(
          (cardSummary.completedChecklistItemCount /
            cardSummary.checklistItemCount) *
            100,
        )
      : 0;
  const hasDueDate = !!dueDate;

  return (
    <div
      className={twMerge(
        "flex flex-col overflow-hidden rounded-lg bg-light-50 px-3 py-2 text-[14px] leading-[20px] text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/5 outline-offset-2 outline-[#2684ff] hover:outline-2 dark:bg-[#242528] dark:text-dark-1000 dark:shadow-none dark:ring-white/5 dark:outline-[#99c8ff]",
        isOpen && "outline-2",
      )}
    >
      {coverUrl && (
        <div className="relative -mx-3 -mt-2 mb-2 h-32 bg-light-300 dark:bg-dark-300">
          <Image
            src={coverUrl}
            alt=""
            fill
            sizes="280px"
            draggable={false}
            className="object-cover"
          />
        </div>
      )}
      {ticketNumber && (
        <span className="mb-1 text-xs text-light-800 dark:text-dark-800">
          {ticketNumber}
        </span>
      )}
      <div className="flex items-start gap-2">
        <DoneCheck
          size="sm"
          isDone={isDone}
          onToggle={onToggleDone}
          className="mt-0.5"
        />
        <span className="min-w-0 wrap-break-word">{title}</span>
      </div>
      {labels.length ||
      members.length ||
      agents.length ||
      cardSummary.checklistItemCount > 0 ||
      cardSummary.hasDescription ||
      cardSummary.hasComments ||
      hasDueDate ||
      cardSummary.attachmentCount > 0 ? (
        <div className="mt-2 flex flex-col justify-end">
          <div className="space-x-0.5">
            {labels.map((label, index) => (
              <Badge
                key={index}
                value={label.name}
                iconLeft={<LabelIcon colourCode={label.colourCode} />}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-1">
            <div className="flex items-center gap-2">
              {cardSummary.hasDescription && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiBars3BottomLeft className="h-4 w-4" />
                </div>
              )}
              {dueDate && (
                <div
                  className={twMerge(
                    "flex items-center gap-1",
                    dueDateClass(dueDate, isDone) ??
                      "text-light-800 dark:text-dark-800",
                  )}
                >
                  <HiOutlineClock className="h-4 w-4" />
                  <span className="text-[11px]">
                    {formatDueDate(dueDate, dateLocale)}
                  </span>
                </div>
              )}
              {cardSummary.hasComments && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiChatBubbleLeft className="h-4 w-4" />
                </div>
              )}
              {cardSummary.attachmentCount > 0 && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiOutlinePaperClip className="h-4 w-4" />
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-1">
              {cardSummary.checklistItemCount > 0 && (
                <div className="flex items-center gap-1 rounded-full border border-light-300 px-2 py-1 dark:border-dark-600">
                  <CircularProgress
                    progress={progress || 2}
                    size="sm"
                    className="shrink-0"
                  />
                  <span className="text-[10px] text-light-900 dark:text-dark-950">
                    {cardSummary.completedChecklistItemCount}/
                    {cardSummary.checklistItemCount}
                  </span>
                </div>
              )}
              {members.length + agents.length > 0 && (
                <div className="isolate flex justify-end -space-x-1 overflow-hidden">
                  {members.map(({ publicId, user, email, status, icon }) => {
                    const avatarUrl = user?.image
                      ? getAvatarUrl(user.image)
                      : undefined;

                    return (
                      <Avatar
                        key={publicId}
                        name={user?.name ?? ""}
                        email={user?.email ?? email ?? ""}
                        imageUrl={avatarUrl}
                        icon={icon}
                        size="sm"
                        paused={status === "paused"}
                      />
                    );
                  })}
                  {agents.map((agent) => (
                    <AgentAvatar key={agent.publicId} agent={agent} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default Card;
