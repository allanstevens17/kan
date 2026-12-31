import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { ChecklistItem, ChecklistPeople } from "./checklistTypes";
import ChecklistItemRow from "./ChecklistItemRow";

interface SortableChecklistItemRowProps {
  item: ChecklistItem;
  cardPublicId: string;
  people?: ChecklistPeople;
  onCreateNewItem: () => void;
  viewOnly: boolean;
}

export default function SortableChecklistItemRow({
  item,
  cardPublicId,
  people,
  onCreateNewItem,
  viewOnly,
}: SortableChecklistItemRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.publicId,
    disabled: viewOnly,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <ChecklistItemRow
        item={item}
        cardPublicId={cardPublicId}
        people={people}
        onCreateNewItem={onCreateNewItem}
        viewOnly={viewOnly}
        dragHandleAttributes={attributes}
        dragHandleListeners={listeners}
        isDragging={isDragging}
      />
    </div>
  );
}
