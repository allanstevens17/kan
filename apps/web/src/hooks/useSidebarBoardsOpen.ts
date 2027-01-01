import { useStoredFlag } from "./useStoredFlag";

/** Fork addition: whether the navigation lists the boards. Kept per browser. */
export const useSidebarBoardsOpen = () =>
  useStoredFlag("kan_sidebar-boards-open");
