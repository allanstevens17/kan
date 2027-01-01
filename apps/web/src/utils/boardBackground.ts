import type { CSSProperties } from "react";

import type { BoardDetailDtoOutput } from "@kan/api-client/hooks";
import type { BoardGradient, BoardSolidColour } from "@kan/shared/constants";

// Fork addition. How each board background is drawn.
export type BoardBackground = NonNullable<BoardDetailDtoOutput["background"]>;

// Trello's own pairs, read from its gradient files on 2026-12-31. Bubble is
// the navy version it shows in dark mode, because white text sits on top.
export const gradientStops: Record<BoardGradient, [string, string]> = {
  bubble: ["#1c2b41", "#09326c"],
  snow: ["#0c66e4", "#37b4c3"],
  ocean: ["#0c66e4", "#09326c"],
  crystal: ["#09326c", "#cd519d"],
  rainbow: ["#6e5dc6", "#e774bb"],
  peach: ["#e34935", "#faa53d"],
  flower: ["#e774bb", "#f87462"],
  earth: ["#1f845a", "#60c6d2"],
  alien: ["#505f79", "#172b4d"],
  volcano: ["#43290f", "#ae2a19"],
};

export const solidColours: Record<BoardSolidColour, string> = {
  blue: "#0079bf",
  orange: "#d29034",
  green: "#519839",
  red: "#b04632",
  purple: "#89609e",
  pink: "#cd5a91",
  lime: "#4bbf6b",
  sky: "#00aecc",
  gray: "#838c91",
};

// Behind a photo until it arrives, dark enough for the white text on top.
const LOADING_COLOUR = "#26323f";

// An SVG rather than a CSS gradient, so the slant follows the shape of the
// window the way Trello's does.
const gradientImage = ([from, to]: [string, string]) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0%" y1="0%" x2="80%" y2="116%"><stop offset="2%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

/** An Unsplash image URL at a given width; their image server does the resizing. */
export const photoUrl = (url: string, width: number) => {
  const sized = new URL(url);
  sized.searchParams.set("auto", "format");
  sized.searchParams.set("fit", "max");
  sized.searchParams.set("q", "80");
  sized.searchParams.set("w", String(width));
  return sized.toString();
};

/** Unsplash asks for credit links to carry the name of the app they came from. */
export const photographerUrl = (username: string) =>
  `https://unsplash.com/@${encodeURIComponent(username)}?utm_source=kan&utm_medium=referral`;

const PHOTO_WIDTHS = [1280, 1920, 2560];

/** The smallest stock width that still looks sharp in a window this wide. */
export const photoWidthFor = (windowWidth: number, pixelRatio: number) => {
  const needed = windowWidth * Math.min(pixelRatio, 2);
  return PHOTO_WIDTHS.find((width) => width >= needed) ?? 2560;
};

/** The image a background needs from the network, if it needs one. */
export const backgroundImageUrl = (
  background: BoardBackground,
  photoWidth: number,
) => {
  if (background.type === "photo") return photoUrl(background.url, photoWidth);
  return background.type === "upload" ? background.url : null;
};

export const backgroundStyle = (
  background: BoardBackground,
  photoWidth: number,
): CSSProperties => {
  if (background.type === "colour")
    return { backgroundColor: solidColours[background.key] };

  if (background.type === "gradient") {
    const stops = gradientStops[background.key];
    return {
      backgroundColor: stops[0],
      backgroundImage: gradientImage(stops),
      backgroundSize: "cover",
    };
  }

  const url = backgroundImageUrl(background, photoWidth);
  return {
    backgroundColor: LOADING_COLOUR,
    ...(url && { backgroundImage: `url(${JSON.stringify(url)})` }),
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
};

export const isSameBackground = (
  a: BoardBackground | null | undefined,
  b: BoardBackground,
) => {
  if (a?.type !== b.type) return false;
  if (a.type === "photo" && b.type === "photo") return a.photoId === b.photoId;
  if (a.type === "upload" && b.type === "upload")
    return a.imagePublicId === b.imagePublicId;
  return "key" in a && "key" in b && a.key === b.key;
};
