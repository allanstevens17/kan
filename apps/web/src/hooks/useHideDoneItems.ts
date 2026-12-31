import { useSyncExternalStore } from "react";

// Which checklists a person has hidden the done items of, on this device.
const STORAGE_KEY = "kan_hide-done-items";
const CHANGE_EVENT = `${STORAGE_KEY}-change`;
const MOST = 200;
const NONE: string[] = [];

let cached: { raw: string | null; ids: string[] } = { raw: null, ids: NONE };

const getSnapshot = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // The same array until it changes, or React renders for ever.
    if (raw !== cached.raw) {
      const ids: unknown = raw ? JSON.parse(raw) : NONE;
      cached = {
        raw,
        ids: Array.isArray(ids)
          ? ids.filter((id): id is string => typeof id === "string")
          : NONE,
      };
    }
    return cached.ids;
  } catch {
    return NONE;
  }
};

export const toggleHideDone = (checklistPublicId: string) => {
  const ids = getSnapshot();
  const next = ids.includes(checklistPublicId)
    ? ids.filter((id) => id !== checklistPublicId)
    : [...ids, checklistPublicId].slice(-MOST);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Nothing is hidden when storage is unavailable.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

const subscribe = (onStoreChange: () => void) => {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
};

export const useHideDone = () =>
  useSyncExternalStore(subscribe, getSnapshot, () => NONE);
