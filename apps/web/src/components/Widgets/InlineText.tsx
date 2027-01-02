import type { ReactNode } from "react";

const PARTS =
  /\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/** Fork addition. Short text with bold, italic, code and links in it. */
export default function InlineText({ children }: { children: string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of children.matchAll(PARTS)) {
    const [whole, bold, italic, code, label, url] = match;
    parts.push(children.slice(end, match.index));
    end = match.index + whole.length;
    const key = match.index;
    if (bold) parts.push(<strong key={key}>{bold}</strong>);
    else if (italic) parts.push(<em key={key}>{italic}</em>);
    else if (code)
      parts.push(
        <code
          key={key}
          className="rounded bg-light-300 px-1 py-0.5 text-[0.9em] dark:bg-dark-400"
        >
          {code}
        </code>,
      );
    else
      parts.push(
        <a
          key={key}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-600 underline underline-offset-2 dark:text-blue-400"
        >
          {label}
        </a>,
      );
  }
  parts.push(children.slice(end));
  return <span className="break-words whitespace-pre-line">{parts}</span>;
}
