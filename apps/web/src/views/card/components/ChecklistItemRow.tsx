import type {
  DraggableAttributes,
  DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { t } from "@lingui/core/macro";
import { HiOutlineCalendar, HiOutlineUser, HiXMark } from "react-icons/hi2";
import { RiDraggable } from "react-icons/ri";
import { twMerge } from "tailwind-merge";

import {
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from "@kan/api-client/hooks";

import type { ChecklistItem, ChecklistPeople } from "./checklistTypes";
import AgentAvatar, { agentLabel } from "~/components/AgentAvatar";
import Avatar from "~/components/Avatar";
import Checkbox from "~/components/Checkbox";
import DateMenu from "~/components/DateMenu";
import PlainTextEditor from "~/components/PlainTextEditor";
import SelectMenu from "~/components/SelectMenu";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePermissions } from "~/hooks/usePermissions";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { dueDateClass, formatDueDate } from "~/utils/dueDate";
import {
  formatMemberDisplayName,
  getAvatarUrl,
  isPlaceholderPublicId,
} from "~/utils/helpers";
import { getCardAgentOptions } from "./agentOptions";
import { getCardMemberOptions } from "./memberOptions";

interface ChecklistItemRowProps {
  item: ChecklistItem;
  cardPublicId: string;
  /** Who an item can be given to. Without it, owners and dates only show. */
  people?: ChecklistPeople;
  onCreateNewItem?: () => void;
  viewOnly?: boolean;
  dragHandleAttributes?: DraggableAttributes;
  dragHandleListeners?: DraggableSyntheticListeners;
  isDragging?: boolean;
}

export default function ChecklistItemRow({
  item,
  cardPublicId,
  people,
  onCreateNewItem,
  viewOnly = false,
  dragHandleAttributes,
  dragHandleListeners,
  isDragging = false,
}: ChecklistItemRowProps) {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();

  const { canDeleteCard } = usePermissions();
  const { dateLocale } = useLocalisation();

  // What the item shows until the card is fetched again.
  const ownerFor = (
    memberPublicId: string | null | undefined,
    agentPublicId: string | null | undefined,
  ) => ({
    member:
      people?.members.find(({ publicId }) => publicId === memberPublicId) ??
      null,
    agent:
      people?.agents.find(({ publicId }) => publicId === agentPublicId) ?? null,
  });

  const updateItem = useUpdateChecklistItem({
    mutation: {
      onMutate: async (vars) => {
        await cardCache.byId.cancel({ cardPublicId });
        const previous = cardCache.byId.getData({ cardPublicId });
        cardCache.byId.setData({ cardPublicId }, (old) => {
          if (!old) return old;
          const updatedChecklists = old.checklists.map((cl) => ({
            ...cl,
            items: cl.items.map((ci) =>
              ci.publicId === item.publicId
                ? {
                    ...ci,
                    ...(vars.data.title !== undefined
                      ? { title: vars.data.title }
                      : {}),
                    ...(vars.data.completed !== undefined
                      ? { completed: vars.data.completed }
                      : {}),
                    ...(vars.data.dueDate !== undefined
                      ? { dueDate: vars.data.dueDate }
                      : {}),
                    ...(vars.data.memberPublicId !== undefined ||
                    vars.data.agentPublicId !== undefined
                      ? ownerFor(
                          vars.data.memberPublicId,
                          vars.data.agentPublicId,
                        )
                      : {}),
                  }
                : ci,
            ),
          }));
          return { ...old, checklists: updatedChecklists };
        });
        return { previous };
      },
      onError: (_err, _vars, ctx) => {
        if (ctx?.previous)
          cardCache.byId.setData({ cardPublicId }, ctx.previous);
        showPopup({
          header: t`Unable to update checklist item`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });

  const deleteItem = useDeleteChecklistItem({
    mutation: {
      onMutate: async () => {
        await cardCache.byId.cancel({ cardPublicId });
        const previous = cardCache.byId.getData({ cardPublicId });
        cardCache.byId.setData({ cardPublicId }, (old) => {
          if (!old) return old;
          const updatedChecklists = old.checklists.map((cl) => ({
            ...cl,
            items: cl.items.filter((ci) => ci.publicId !== item.publicId),
          }));
          return { ...old, checklists: updatedChecklists };
        });
        return { previous };
      },
      onError: (_err, _vars, ctx) => {
        if (ctx?.previous)
          cardCache.byId.setData({ cardPublicId }, ctx.previous);
        showPopup({
          header: t`Unable to delete checklist item`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });

  const handleToggleCompleted = () => {
    if (viewOnly) return;
    updateItem.mutate({
      checklistItemPublicId: item.publicId,
      data: { completed: !item.completed },
    });
  };

  const commitTitle = (plain: string) => {
    if (!plain || plain === item.title) return;
    updateItem.mutate({
      checklistItemPublicId: item.publicId,
      data: { title: plain },
    });
  };

  const handleDelete = () => {
    if (viewOnly) return;
    deleteItem.mutate({ checklistItemPublicId: item.publicId });
  };

  // One being added has no ID to save anything under yet.
  const canAssign =
    !viewOnly && !!people && !isPlaceholderPublicId(item.publicId);
  const dueDate = item.dueDate ? new Date(item.dueDate) : null;
  const { member, agent } = item;
  const memberName = formatMemberDisplayName(
    member?.user?.name ?? null,
    member?.email ?? null,
  );
  const ownerName = agent ? agentLabel(agent) : member ? memberName : null;

  const dueDateLabel = dueDate && (
    <span
      className={twMerge(
        "text-xs whitespace-nowrap text-light-900 dark:text-dark-900",
        dueDateClass(dueDate, item.completed),
      )}
    >
      {formatDueDate(dueDate, dateLocale)}
    </span>
  );
  const ownerAvatar = agent ? (
    <AgentAvatar agent={agent} />
  ) : member ? (
    <Avatar
      size="sm"
      name={member.user?.name ?? ""}
      email={member.email ?? ""}
      imageUrl={
        member.user?.image ? getAvatarUrl(member.user.image) : undefined
      }
      title={memberName}
    />
  ) : null;

  // Empty ones wait for the pointer. Where there is none they stay, faintly.
  const quietClass =
    "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:not-focus-within:opacity-40";
  const emptyIconClass =
    "flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-light-800 text-light-900 hover:border-light-1000 hover:text-light-1000 dark:border-dark-800 dark:text-dark-900 dark:hover:border-dark-1000 dark:hover:text-dark-1000";

  const ownerMenu = () => {
    const members = getCardMemberOptions(
      people?.members ?? [],
      member ? [member.publicId] : [],
    );
    const agents = getCardAgentOptions(
      people?.agents ?? [],
      agent ? [agent.publicId] : [],
    );
    return (
      <SelectMenu
        align="end"
        ariaLabel={ownerName ? t`Assigned to ${ownerName}` : t`Assign item`}
        options={[...members, ...agents]}
        selectedKey={agent?.publicId ?? member?.publicId ?? null}
        onSelect={(key) =>
          updateItem.mutate({
            checklistItemPublicId: item.publicId,
            data: agents.some((option) => option.key === key)
              ? { agentPublicId: key }
              : { memberPublicId: key },
          })
        }
        onClear={() =>
          updateItem.mutate({
            checklistItemPublicId: item.publicId,
            data: agent ? { agentPublicId: null } : { memberPublicId: null },
          })
        }
        clearLabel={t`Unassign`}
        className={twMerge("flex rounded-full", !ownerAvatar && quietClass)}
      >
        {ownerAvatar ?? (
          <span className={emptyIconClass}>
            <HiOutlineUser className="h-3.5 w-3.5" />
          </span>
        )}
      </SelectMenu>
    );
  };

  return (
    <div
      className={twMerge(
        "group relative flex min-h-9 items-start gap-3 rounded-md py-1.5 pr-1 pl-2 hover:bg-light-200 dark:hover:bg-dark-200",
        isDragging && "opacity-80",
      )}
    >
      {!viewOnly && (
        <div
          {...dragHandleAttributes}
          {...dragHandleListeners}
          className="absolute top-1/2 -left-2.5 flex h-[20px] w-4 -translate-y-1/2 cursor-grab items-center justify-center opacity-0 transition-opacity group-hover:opacity-75 hover:opacity-100 active:cursor-grabbing"
        >
          <RiDraggable className="h-4 w-4 text-light-700 dark:text-dark-700" />
        </div>
      )}

      <label className="relative mt-[5px] inline-flex shrink-0">
        <Checkbox
          checked={item.completed}
          onChange={(e) => {
            if (viewOnly) {
              e.preventDefault();
              return;
            }
            handleToggleCompleted();
          }}
          aria-label={item.title}
          className={viewOnly ? "cursor-default" : undefined}
        />
      </label>

      <div className="min-w-0 flex-1 py-0.5">
        <PlainTextEditor
          key={item.clientId ?? item.publicId}
          content={item.title}
          readOnly={viewOnly}
          placeholder={t`Add details...`}
          onBlur={commitTitle}
          onEnter={(plain) => {
            commitTitle(plain);
            onCreateNewItem?.();
          }}
          onEscape={() => undefined}
          className={twMerge(
            "m-0 min-h-[20px] w-full p-0 text-[14px] leading-[20px] wrap-anywhere text-light-1000 dark:text-dark-1000",
            item.completed && "text-light-900 dark:text-dark-900",
            viewOnly && "cursor-default",
          )}
        />
      </div>

      <div className="flex min-h-6 shrink-0 items-center gap-1.5">
        {canAssign ? (
          <>
            <DateMenu
              align="end"
              date={dueDate}
              onChange={(next) =>
                updateItem.mutate({
                  checklistItemPublicId: item.publicId,
                  data: { dueDate: next?.toISOString() ?? null },
                })
              }
              ariaLabel={t`Due date`}
              className={twMerge(
                "flex rounded-md",
                dueDateLabel
                  ? "px-1.5 py-1 hover:bg-light-300 dark:hover:bg-dark-400"
                  : quietClass,
              )}
            >
              {dueDateLabel ?? (
                <span className={emptyIconClass}>
                  <HiOutlineCalendar className="h-3.5 w-3.5" />
                </span>
              )}
            </DateMenu>
            {ownerMenu()}
          </>
        ) : (
          <>
            {dueDateLabel}
            {ownerAvatar}
          </>
        )}
        {!viewOnly && canDeleteCard && (
          <button
            type="button"
            aria-label={t`Delete item`}
            // Keeps the focus in the item, which on a touch screen is what
            // shows this button.
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleDelete}
            className="rounded-md p-1 text-light-900 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-light-300 dark:text-dark-900 dark:hover:bg-dark-400 [@media(hover:none)]:hidden group-focus-within:[@media(hover:none)]:block"
          >
            <HiXMark size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
