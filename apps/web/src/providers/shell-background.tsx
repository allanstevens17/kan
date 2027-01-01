import { createContext, useContext, useEffect, useState } from "react";

import type { BoardBackground } from "~/utils/boardBackground";
import { loadBackground } from "~/utils/loadBackground";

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

/**
 * What to draw now: the last background stays up until the next one's image
 * is here. With none before it, the next shows its loading colour meanwhile.
 */
export function useReadyBackground(background: BoardBackground | null) {
  const [ready, setReady] = useState<BoardBackground | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void loadBackground(background).then(() => {
      if (isCurrent) setReady(background);
    });
    return () => {
      isCurrent = false;
    };
  }, [background]);

  return background && (ready ?? background);
}
