import type { EditorView } from "@tiptap/pm/view";
import Router from "next/router";

import { boardUrlWithCard } from "./board-return-url";
import { ownAddresses } from "./siteUrl";

/**
 * Fork addition. Where a link leads on this site, or null if it leads
 * somewhere else. Any of the site's addresses will do, as a link can be
 * written on one and read on another.
 */
export function ownPath(href: string, addresses: string[]) {
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  const isOwn = addresses.some(
    (address) =>
      URL.canParse(address) && new URL(address).origin === url.origin,
  );
  // An app's address, such as kan://, has no origin, and neither has mailto:.
  if (!isOwn || url.origin === "null" || url.pathname.startsWith("/api/"))
    return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** On a board, a card opens in the panel over what is being read. */
export function pathFrom(path: string, route: string, asPath: string) {
  const cardPublicId = /^\/cards\/([a-z0-9]{12})$/.exec(path)?.[1];
  return cardPublicId && route.startsWith("/boards/[...")
    ? boardUrlWithCard(asPath, cardPublicId)
    : path;
}

/** The path of the link that was clicked, unless the browser should open it. */
function clickedPath(event: MouseEvent) {
  const { target } = event;
  const isPlain =
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey;
  // Visitors of a public board stay on it.
  if (!isPlain || Router.pathname.startsWith("/[workspaceSlug]")) return null;
  const link = target instanceof Element && target.closest("a");
  return link ? ownPath(link.href, ownAddresses()) : null;
}

const open = (path: string) =>
  void Router.push(pathFrom(path, Router.pathname, Router.asPath));

/** For an editor: opens links to this site here instead of in a new tab. */
export const ownLinkProps = {
  // While editing, a click is only a click if nothing was selected.
  handleClick: (view: EditorView, _position: number, event: MouseEvent) => {
    const path = view.editable && clickedPath(event);
    if (!path) return false;
    // So Esc closes the card that opens, and the text is saved.
    view.dom.blur();
    open(path);
    return true;
  },
  handleDOMEvents: {
    click: (view: EditorView, event: MouseEvent) => {
      const path = clickedPath(event);
      if (!path) return false;
      event.preventDefault();
      if (!view.editable) open(path);
      return true;
    },
  },
};
