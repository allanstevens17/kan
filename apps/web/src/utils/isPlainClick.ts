import type { MouseEvent } from "react";

/**
 * Whether a click on a link just follows it. The others, such as with Cmd held,
 * open it in a new tab.
 */
export const isPlainClick = (event: MouseEvent) =>
  event.button === 0 &&
  !event.defaultPrevented &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;
