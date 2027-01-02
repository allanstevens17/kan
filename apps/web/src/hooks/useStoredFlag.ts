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
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Fork addition: a choice kept per browser. Null until one is made. */
export function useStoredChoice(key: string) {
  const choice = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const set = useCallback(
    (choice: string) => {
      try {
        localStorage.setItem(key, choice);
      } catch {
        // Without storage it stays as it was.
      }
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [choice, set] as const;
}

/** The same for what is on or off. Off until it is turned on. */
export function useStoredFlag(key: string) {
  const [choice, choose] = useStoredChoice(key);
  const set = useCallback((isOn: boolean) => choose(String(isOn)), [choose]);
  return [choice === "true", set] as const;
}
