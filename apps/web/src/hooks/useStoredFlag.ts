import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const read = (key: string) => {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
};

/** Fork addition: a choice kept per browser. Off until it is turned on. */
export function useStoredFlag(key: string) {
  const isOn = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => false,
  );
  const set = useCallback(
    (isOn: boolean) => {
      try {
        localStorage.setItem(key, String(isOn));
      } catch {
        // Without storage it stays off.
      }
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [isOn, set] as const;
}
