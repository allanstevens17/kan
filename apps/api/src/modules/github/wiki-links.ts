// Fork addition: which files the [[links]] in a file are about.
import { posix } from "node:path";

import { WIKI_LINK, wikiLinkParts } from "@kan/shared/utils";

const MAX_LINKS = 1000;

const withoutExtension = (path: string) =>
  path.replace(/\.(md|markdown|mdx|txt)$/i, "").toLowerCase();

/** The places a text links to, each once. */
export function wikiTargets(text: string) {
  const targets = new Set<string>();
  for (const [, inside = ""] of text.matchAll(WIKI_LINK)) {
    const { target } = wikiLinkParts(inside);
    if (target) targets.add(target);
    if (targets.size === MAX_LINKS) break;
  }
  return [...targets];
}

/**
 * The file each place is about, of those there are. It can be written from the
 * top of the repository, from the file's own folder, or as just the end of a
 * path if only one file ends like that. Case and extension don't matter.
 */
export function findFiles(targets: string[], paths: string[], from: string) {
  const whole = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const path of paths) {
    const key = withoutExtension(path);
    if (!whole.has(key)) whole.set(key, path);
    const name = posix.basename(key);
    const same = byName.get(name);
    if (same) same.push(path);
    else byName.set(name, [path]);
  }
  const folder = posix.dirname(from);
  return targets.flatMap((target) => {
    const key = withoutExtension(target.replace(/^\/+/, ""));
    const ending = `/${posix.normalize(key)}`;
    const near = posix.join(folder, key).toLowerCase();
    const similar = (byName.get(posix.basename(key)) ?? []).filter((path) =>
      `/${withoutExtension(path)}`.endsWith(ending),
    );
    const path =
      whole.get(key) ??
      whole.get(near) ??
      (similar.length === 1 ? similar[0] : undefined);
    return path ? [{ target, path }] : [];
  });
}
