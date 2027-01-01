import type { BoardBackground } from "./boardBackground";
import { backgroundImageUrl, photoWidthFor } from "./boardBackground";

// Fork addition. Gets a board's background image before it is needed.

/** The width to ask Unsplash for in this window. */
export const currentPhotoWidth = () =>
  photoWidthFor(window.innerWidth, window.devicePixelRatio);

const loads = new Map<string, Promise<void>>();

/**
 * Loads a background's image into the browser's cache, once. Settles when it
 * can be drawn, or has failed; a failed one is tried again next time.
 */
export const loadBackground = (
  background: BoardBackground | null,
): Promise<void> => {
  const url = background && backgroundImageUrl(background, currentPhotoWidth());
  if (!url) return Promise.resolve();

  const started = loads.get(url);
  if (started) return started;

  const image = new Image();
  image.src = url;
  const load = image.decode().catch(() => void loads.delete(url));
  loads.set(url, load);
  return load;
};

// Long enough that running the pointer down a list doesn't load all of it.
const HOVER_MS = 50;
let hover: ReturnType<typeof setTimeout> | undefined;

/** For a link to a board: starts loading its background when pointed at. */
export const loadsBackground = (background: BoardBackground | null) => ({
  onPointerEnter: () => {
    clearTimeout(hover);
    hover = setTimeout(() => void loadBackground(background), HOVER_MS);
  },
  onPointerLeave: () => clearTimeout(hover),
  onFocus: () => void loadBackground(background),
});
