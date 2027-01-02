import { useSyncExternalStore } from "react";

import { env } from "@kan/shared/env";

/**
 * Fork addition. The address this person is using, since the site can answer
 * on more than one. Browser only: use the hook for anything shown on a page.
 */
export const siteUrl = () => window.location.origin;

/** The address the site is set up on. */
export const mainUrl = () => env("NEXT_PUBLIC_BASE_URL") ?? "";

/** Every address the site answers on. Browser only. */
export const ownAddresses = () => [
  siteUrl(),
  mainUrl(),
  ...(env("NEXT_PUBLIC_OTHER_ADDRESSES") ?? "")
    .split(",")
    .map((address) => address.trim()),
];

const subscribe = () => () => undefined;

/** The same, starting from the main address to match what the server rendered. */
export const useSiteUrl = () =>
  useSyncExternalStore(subscribe, siteUrl, mainUrl);
