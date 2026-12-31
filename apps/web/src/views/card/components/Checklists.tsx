import type { DragEndEvent } from "@dnd-kit/core";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { t } from "@lingui/core/macro";
import { useMemo } from "react";
import { HiOutlineTrash, HiPlus } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useUpdateChecklistItem } from "@kan/api-client/hooks";

import type { Checklist, ChecklistPeople } from "./checklistTypes";
import { toggleHideDone, useHideDone } from "~/hooks/useHideDoneItems";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import ChecklistNameInput from "./ChecklistNameInput";
import NewChecklistItemForm from "./NewChecklistItemForm";
import SortableChecklistItemRow from "./SortableChecklistItemRow";

const headingButtonClass =
  "shrink-0 rounded-md px-2 py-1 text-xs text-light-900 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000";

interface ChecklistsProps {
  checklists: Checklist[];
  cardPublicId: string;
  people?: ChecklistPeople;
  activeChecklistForm?: string | null;
  setActiveChecklistForm?: (id: string | null) => void;
  viewOnly?: boolean;
}

export default function Checklists({
  checklists,
  cardPublicId,
  people,
  activeChecklistForm,
  setActiveChecklistForm,
  viewOnly = false,
}: ChecklistsProps) {
  const { openModal } = useModal();
  const { showPopup } = usePopup();

  const cardCache = useCardCache();
  const { canDeleteCard } = usePermissions();
  const hidesDone = useHideDone();

  const reorderItemMutation = useUpdateChecklistItem({
    mutation: {
      onMutate: async (vars) => {
        await cardCache.byId.cancel({ cardPublicId });
        const previous = cardCache.byId.getData({ cardPublicId });

        cardCache.byId.setData({ cardPublicId }, (old) => {
          if (!old) return old;

          const updatedChecklists = old.checklists.map((cl) => {
            const itemIndex = cl.items.findIndex(
              (item) => item.publicId === vars.checklistItemPublicId,
            );

            if (itemIndex === -1 || vars.data.index === undefined) return cl;

            const newIndex = vars.data.index;
            const items = Array.from(cl.items);
            const [movedItem] = items.splice(itemIndex, 1);
            if (!movedItem) return cl;
            items.splice(newIndex, 0, movedItem);

            return { ...cl, items };
          });

          return { ...old, checklists: updatedChecklists };
        });

        return { previous };
      },
      onError: (_err, _vars, ctx) => {
        if (ctx?.previous)
          cardCache.byId.setData({ cardPublicId }, ctx.previous);
        showPopup({
          header: t`Unable to reorder checklist item`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await cardCache.byId.invalidate({ cardPublicId });
      },
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const itemIdsByChecklist = useMemo(
    () =>
      new Map(
        checklists.map((checklist) => [
          checklist.publicId,
          checklist.items.map((item) => item.publicId),
        ]),
      ),
    [checklists],
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;

    const checklist = checklists.find((cl) =>
      cl.items.some((item) => item.publicId === active.id),
    );
    if (!checklist) return;

    const overIndex = checklist.items.findIndex(
      (item) => item.publicId === over.id,
    );
    if (overIndex === -1) return;

    const oldIndex = checklist.items.findIndex(
      (item) => item.publicId === active.id,
    );
    if (oldIndex === overIndex) return;

    reorderItemMutation.mutate({
      checklistItemPublicId: String(active.id),
      data: { index: overIndex },
    });
  };

  if (checklists.length === 0) return null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <div className="flex flex-col gap-6">
        {checklists.map((checklist) => {
          const { publicId, items } = checklist;
          const total = items.length;
          const done = items.filter((item) => item.completed).length;
          const hideDone = done > 0 && hidesDone.includes(publicId);
          const isAdding = activeChecklistForm === publicId;

          return (
            <section key={publicId} aria-label={checklist.name}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <ChecklistNameInput
                    checklistPublicId={publicId}
                    initialName={checklist.name}
                    cardPublicId={cardPublicId}
                    viewOnly={viewOnly}
                  />
                </div>
                {done > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleHideDone(publicId)}
                    className={headingButtonClass}
                  >
                    {hideDone ? t`Show done (${done})` : t`Hide done`}
                  </button>
                )}
                {!viewOnly && canDeleteCard && (
                  <button
                    type="button"
                    aria-label={t`Delete checklist`}
                    title={t`Delete checklist`}
                    className={headingButtonClass}
                    onClick={() => openModal("DELETE_CHECKLIST", publicId)}
                  >
                    <HiOutlineTrash size={14} />
                  </button>
                )}
              </div>
              {total > 0 && (
                <div className="mt-1.5 mb-2 flex items-center gap-2 text-xs text-light-900 tabular-nums dark:text-dark-900">
                  <div
                    role="progressbar"
                    aria-label={checklist.name}
                    aria-valuenow={done}
                    aria-valuemin={0}
                    aria-valuemax={total}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-light-400 dark:bg-dark-500"
                  >
                    <div
                      className={twMerge(
                        "h-full rounded-full bg-indigo-600 transition-[width]",
                        done === total && "bg-green-600",
                      )}
                      style={{ width: `${(done / total) * 100}%` }}
                    />
                  </div>
                  {done}/{total}
                </div>
              )}

              <SortableContext
                items={itemIdsByChecklist.get(publicId) ?? []}
                strategy={verticalListSortingStrategy}
              >
                {/* Out by the row's own padding, to line up with the heading. */}
                <div className="-mx-2">
                  {items
                    .filter((item) => !hideDone || !item.completed)
                    .map((item) => (
                      <SortableChecklistItemRow
                        key={
                          (item as { clientId?: string }).clientId ??
                          item.publicId
                        }
                        item={item}
                        cardPublicId={cardPublicId}
                        people={people}
                        onCreateNewItem={() =>
                          setActiveChecklistForm?.(publicId)
                        }
                        viewOnly={viewOnly}
                      />
                    ))}
                </div>
              </SortableContext>
              {!viewOnly && (
                <div className="-mx-2">
                  {isAdding ? (
                    <NewChecklistItemForm
                      checklistPublicId={publicId}
                      cardPublicId={cardPublicId}
                      onCancel={() => setActiveChecklistForm?.(null)}
                      readOnly={viewOnly}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveChecklistForm?.(publicId)}
                      className="flex h-9 w-full items-center gap-3 rounded-md pl-2 text-left text-[14px] text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
                    >
                      <HiPlus size={14} />
                      {t`Add an item`}
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </DndContext>
  );
}
