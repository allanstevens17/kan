import { useSyncExternalStore } from "react";

const STORAGE_KEY = "kan_sidebar-boards-open";
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const read = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

const setIsOpen = (isOpen: boolean) => {
  try {
    localStorage.setItem(STORAGE_KEY, String(isOpen));
  } catch {
    // Without storage it stays folded.
  }
  listeners.forEach((listener) => listener());
};

/** Fork addition: whether the navigation lists the boards. Kept per browser. */
export const useSidebarBoardsOpen = () =>
  [useSyncExternalStore(subscribe, read, () => false), setIsOpen] as const;
