// Fork addition: getting a file from GitHub ready to be read here.
import {
  firstLevelHeading,
  WIKI_LINK,
  wikiLinkParts,
  withoutMarkdownComments,
} from "@kan/shared/utils";

/** What the person looking at a file can open on GitHub. */
export interface FileLinks {
  /** Whether links to the same repository lead anywhere for them. */
  canOpen: boolean;
  /** Where the [[links]] go, by what is between the brackets. */
  urls: ReadonlyMap<string, string>;
}

const SMALL_WORDS = new Set(
  "a an and as at but by for from in into of on or the to vs with".split(" "),
);

/**
 * The name of a file from where it is: "people/ann-lee" is "Ann Lee". What
 * doesn't look like that stays as it was written.
 */
export function nameFromPath(target: string) {
  const name =
    target
      .replace(/\/+$/, "")
      .split("/")
      .pop()
      ?.replace(/\.(md|markdown|mdx|txt)$/i, "") ?? "";
  const [, date, rest = ""] =
    /^(\d{4}-\d{2}-\d{2})(?:[-_ ](.+))?$/.exec(name) ?? [];
  if (date && !rest) return date;
  const words = date ? rest : name;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(words)) return words || target;
  const title = words
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word, index) =>
      // Someone who used capitals meant them.
      word !== word.toLowerCase() || (index > 0 && SMALL_WORDS.has(word))
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
  return date ? `${title} (${date})` : title;
}

/** As GitHub makes the address of a heading. */
const headingId = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

/** What a [[link]] says, and where it goes if it goes anywhere. */
function wikiLink(inside: string, links: FileLinks) {
  const { target, heading, words } = wikiLinkParts(inside);
  const url = links.urls.get(target);
  const id = headingId(heading);
  return {
    label: words || (target ? nameFromPath(target) : heading),
    // Brackets in an address would end a link in Markdown.
    url:
      url &&
      `${url}${id && `#${id}`}`.replace(/\(/g, "%28").replace(/\)/g, "%29"),
  };
}

/** A line of text in parts, for where it isn't shown as Markdown. */
export function textAndLinks(text: string, links: FileLinks) {
  const parts: { text: string; url?: string }[] = [];
  let from = 0;
  for (const match of text.matchAll(WIKI_LINK)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    const { label, url } = wikiLink(match[1] ?? "", links);
    parts.push({ text: label, url });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** Code in a line, which stays as it is, or a [[link]]. */
const CODE_OR_WIKI_LINK = new RegExp(
  "(`{1,3})[^`\\n]{1,500}\\1|" + WIKI_LINK.source,
  "g",
);

const wikiLinksAsMarkdown = (markdown: string, links: FileLinks) =>
  markdown.replace(
    CODE_OR_WIKI_LINK,
    (all: string, _ticks: string | undefined, inside: string | undefined) => {
      if (inside === undefined) return all;
      const { label, url } = wikiLink(inside, links);
      const words = label.replace(/[\\`*_~<>|]/g, "\\$&");
      return url ? `[${words}](${url})` : words;
    },
  );

/** Whether it has links that only some can open. */
export const hasFileLinks = (text: string) =>
  text.search(WIKI_LINK) >= 0 ||
  /\]\([ \t]{0,9}<?(?![a-z][a-z\d+.-]{0,20}:|\/\/|[\s)])/i.test(text);

const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

/**
 * What a file's header says, one line per name. It isn't a full YAML reader:
 * lists are put on one line, and what is nested deeper is shown as written.
 */
export function headerDetails(header: string) {
  const details: { name: string; values: string[] }[] = [];
  for (const line of header.split(/\r?\n/)) {
    const field = /^(["']?)([^\s:#-][^:]*)\1:(?:\s+(.*))?$/.exec(line);
    if (field?.[2]) {
      const value = field[3]?.trim() ?? "";
      // Not a [[link]], which looks like a list in a list.
      const list = /^\[(?!\[[^[])(.*)\]$/.exec(value)?.[1];
      // Text that starts on the next line.
      const isBlock = /^[>|][+-]?\d?$/.test(value);
      details.push({
        name: field[2].trim(),
        values:
          list !== undefined
            ? list.split(",").map(unquote)
            : isBlock
              ? []
              : [unquote(value)],
      });
    } else if (line.trim() && !line.trim().startsWith("#"))
      details.at(-1)?.values.push(unquote(line.trim().replace(/^-\s+/, "")));
  }
  return (
    details
      .map(({ name, values }) => ({
        name,
        value: values.filter(Boolean).join(", "),
      }))
      // The title is shown above it.
      .filter(({ name, value }) => value && name !== "title")
  );
}

const isFence = (line: string) => /^\s*(```|~~~)/.test(line);

/** Changes everything but blocks of code. */
function outsideCode(markdown: string, change: (text: string) => string) {
  const parts: { isCode: boolean; lines: string[] }[] = [
    { isCode: false, lines: [] },
  ];
  for (const line of markdown.split("\n")) {
    const last = parts[parts.length - 1];
    if (!last) break;
    if (!isFence(line)) last.lines.push(line);
    else if (last.isCode) {
      last.lines.push(line);
      parts.push({ isCode: false, lines: [] });
    } else parts.push({ isCode: true, lines: [line] });
  }
  return parts
    .filter(({ lines }) => lines.length)
    .map(({ isCode, lines }) => {
      const text = lines.join("\n");
      return isCode ? text : change(text);
    })
    .join("\n");
}

/** Where a link in the file goes, or null if nowhere. */
function resolve(target: string, fileUrl: string) {
  const [, root = ""] =
    /^(https?:\/\/[^/]+\/[^/]+\/[^/]+\/blob\/[^/]+)\//.exec(fileUrl) ?? [];
  try {
    const url = new URL(
      target.startsWith("/") && !target.startsWith("//")
        ? `${root}${target}`
        : target,
      fileUrl,
    );
    return ["http:", "https:", "mailto:"].includes(url.protocol)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * The text as it can be shown here: links to other files go to GitHub, and so
 * do pictures in the repository, which only GitHub can show. They are just text
 * for those who can't open them. Without notes to whoever edits it, and without
 * its title, which is shown above it.
 */
export function readable(
  content: string,
  title: string,
  fileUrl: string,
  links: FileLinks,
) {
  const text = outsideCode(content, (markdown) =>
    wikiLinksAsMarkdown(withoutMarkdownComments(markdown), links).replace(
      /(!?)\[([^\]\n]{0,500})\]\([ \t]{0,9}<?([^)\s>]{1,2000})>?([ \t]{1,9}"[^"\n]{0,500}")?[ \t]{0,9}\)/g,
      (_all, image: string, label: string, target: string, note = "") => {
        if (/^https?:\/\//i.test(target)) return _all;
        const isElsewhere = /^([a-z][a-z\d+.-]*:|\/\/)/i.test(target);
        const url =
          links.canOpen || isElsewhere ? resolve(target, fileUrl) : null;
        const words = label || target;
        return url ? `[${words}](${url}${image ? "" : note})` : words;
      },
    ),
  ).trim();
  const [first = "", ...rest] = text.split("\n");
  return firstLevelHeading(first) === title ? rest.join("\n").trim() : text;
}

const PART_LENGTH = 20_000;

/** The start of a long text, up to where a paragraph ends. Null if all of it. */
export function firstPart(text: string, length = PART_LENGTH) {
  // A little more is better than a button for it.
  if (text.length <= length * 1.25) return null;
  const start = text.slice(0, length);
  let end = start.lastIndexOf("\n\n");
  const isOpen = (part: string) =>
    part.split("\n").filter(isFence).length % 2 === 1;
  // Not halfway through a block of code.
  while (end > 0 && isOpen(start.slice(0, end)))
    end = start.lastIndexOf("\n\n", end - 1);
  return end > 0 ? start.slice(0, end) : null;
}
