// Fork addition: getting a file from GitHub ready to be read here.
import { firstLevelHeading, withoutMarkdownComments } from "@kan/shared/utils";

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
      const list = /^\[(.*)\]$/.exec(value)?.[1];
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
 * do pictures in the repository, which only GitHub can show. Without notes to
 * whoever edits it, and without its title, which is shown above it.
 */
export function readable(content: string, title: string, fileUrl: string) {
  const text = outsideCode(content, (markdown) =>
    withoutMarkdownComments(markdown).replace(
      /(!?)\[([^\]\n]{0,500})\]\([ \t]{0,9}<?([^)\s>]{1,2000})>?([ \t]{1,9}"[^"\n]{0,500}")?[ \t]{0,9}\)/g,
      (_all, image: string, label: string, target: string, note = "") => {
        if (/^https?:\/\//i.test(target)) return _all;
        const url = resolve(target, fileUrl);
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
