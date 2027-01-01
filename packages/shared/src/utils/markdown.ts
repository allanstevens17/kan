// Fork addition. Written without regular expressions that look at a text over
// and over: a file made for it could keep the server busy for minutes.

/** Without notes to whoever edits it. One that was never closed stays. */
export function withoutMarkdownComments(text: string) {
  let rest = "";
  let from = 0;
  for (;;) {
    const start = text.indexOf("<!--", from);
    const end = start < 0 ? -1 : text.indexOf("-->", start + 4);
    if (end < 0) return rest + text.slice(from);
    rest += text.slice(from, start);
    from = end + 3;
  }
}

/**
 * Links as wikis write them: [[place]], [[place#heading]] or [[place|words]].
 * Not the ones in [[1]](address), which already say where they go.
 */
export const WIKI_LINK = /!?\[\[([^[\]\n]{1,500})\]\](?!\()/g;

/** What is between the brackets, in parts. */
export function wikiLinkParts(inside: string) {
  // In a table the line before the words has a backslash.
  const [place = "", ...words] = inside.split(/\\?\|/);
  const [target = "", ...heading] = place.split("#");
  return {
    target: target.trim(),
    heading: heading.join("#").trim(),
    words: words.join("|").trim(),
  };
}

/** What the line says if it is a heading of the first level. */
export function firstLevelHeading(line: string) {
  if (!/^#[ \t]/.test(line)) return undefined;
  const text = line.slice(1).trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end--;
  // Only after a space, so that "C#" keeps its own.
  const isClosed = end === 0 || /\s/.test(text[end - 1] ?? "");
  return (isClosed ? text.slice(0, end).trimEnd() : text) || undefined;
}
