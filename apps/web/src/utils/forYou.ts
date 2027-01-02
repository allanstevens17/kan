import { t } from "@lingui/core/macro";

// Fork addition: the address and name of someone's For you area.

export const FOR_YOU_URL = "/for-you";

/** Its name as whoever looks at it reads it. */
export const areaName = (person: { name: string | null; isYou: boolean }) =>
  person.isYou ? t`For you` : t`For ${person.name ?? t`Someone`}`;
