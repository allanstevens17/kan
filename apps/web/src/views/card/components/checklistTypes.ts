import type { useBoardAssignableMembers } from "./memberOptions";
import type { BoardAgent } from "~/utils/agents";
import type { CardDetail } from "~/utils/cardCache";

export type Checklist = CardDetail["checklists"][number];

export type ChecklistItem = Omit<Checklist["items"][number], "index"> & {
  /** Set on one just added, so it keeps its place once it has its real ID. */
  clientId?: string;
};

export interface ChecklistPeople {
  members: NonNullable<ReturnType<typeof useBoardAssignableMembers>>;
  agents: BoardAgent[];
}
