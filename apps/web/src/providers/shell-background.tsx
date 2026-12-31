import { createContext, useContext, useEffect } from "react";

import type { BoardBackground } from "~/utils/boardBackground";

// Fork addition. A board draws its background behind the whole window, side
// navigation included, so the page hands it up to the shell around it.
export const ShellBackgroundContext = createContext<
  (background: BoardBackground | null) => void
>(() => undefined);

export function useShellBackground(
  background: BoardBackground | null | undefined,
) {
  const setBackground = useContext(ShellBackgroundContext);

  useEffect(() => {
    setBackground(background ?? null);
  }, [background, setBackground]);

  // Only on the way out: clearing between two backgrounds would flash.
  useEffect(() => () => setBackground(null), [setBackground]);
}
