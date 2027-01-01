import type { ParsedUrlQuery } from "querystring";

/** ?done=hide leaves out the cards marked done. */
export const HIDE_DONE = "hide";

export const isHidingDone = ({ done }: ParsedUrlQuery) => done === HIDE_DONE;
