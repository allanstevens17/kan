// Fork addition: the header some Markdown files start with, between two lines
// of dashes.
import { firstLevelHeading, withoutMarkdownComments } from "@kan/shared/utils";

// What ends it is a line of its own, not the end of a line.
const HEADER =
  /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export function splitHeader(text: string) {
  const match = HEADER.exec(text);
  // Two lines between parts of a text aren't a header.
  if (!match || (match[1] && !/^[\w"'][^\n:]*:/m.test(match[1])))
    return { header: "", body: text.replace(/^\uFEFF/, "") };
  return { header: match[1] ?? "", body: text.slice(match[0].length) };
}

const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

/**
 * Whether the file says it may not be shown, with "restricted" in its header.
 * Anything but a plain no counts, so that a slip doesn't show the file.
 */
export function isRestricted(content: string) {
  // Also in a header with empty lines above it, or one that was never closed.
  const text = content.trimStart();
  const start = /^---[ \t]*\r?\n/.exec(text);
  if (!start) return false;
  const { header } = splitHeader(text);
  const lines = (header || text.slice(start[0].length)).split(/\r?\n/);
  return lines.some((line) => {
    const value = /^\s*["']?restricted["']?\s*:(.*)$/i.exec(line)?.[1];
    if (value === undefined) return false;
    return !/^(false|no|off|0|null|~)$/i.test(
      unquote(value.replace(/\s#.*$/, "")),
    );
  });
}

/** What to call the file: its title, its first heading, or its own name. */
export function titleOf(path: string, header: string, body: string) {
  const fileName = path.split("/").pop() ?? path;
  const inHeader = unquote(/^title[ \t]*:(.*)$/im.exec(header)?.[1] ?? "");
  // Text that goes on below isn't worth reading for a title.
  if (inHeader && !/^[>|][+-]?\d?$/.test(inHeader)) return inHeader;
  if (/\.txt$/i.test(path)) return fileName;
  const [line = ""] = withoutMarkdownComments(body).trimStart().split("\n", 1);
  const heading = firstLevelHeading(line);
  return heading ?? fileName.replace(/\.[^.]+$/, "");
}
