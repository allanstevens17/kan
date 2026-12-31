// Fork addition: a list on a board can carry one of these colours. The key is
// what the database and the API store; how each one is drawn in light and dark
// mode lives in the web app (apps/web/src/utils/listColours.ts).
export const listColours = [
  "yellow",
  "orange",
  "red",
  "pink",
  "purple",
  "blue",
  "teal",
  "green",
  "brown",
] as const;

export type ListColour = (typeof listColours)[number];

export const isListColour = (value: unknown): value is ListColour =>
  typeof value === "string" &&
  (listColours as readonly string[]).includes(value);
