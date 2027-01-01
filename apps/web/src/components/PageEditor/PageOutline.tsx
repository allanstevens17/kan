import type { Editor } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import { useEditorState } from "@tiptap/react";

/** Fork addition. The headings of a page, to jump to. */
export default function PageOutline({ editor }: { editor: Editor }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor }) => {
      const found: { text: string; level: number; at: number }[] = [];
      editor.state.doc.descendants((node, at) => {
        if (node.type.name === "heading" && node.textContent.trim())
          found.push({
            text: node.textContent,
            level: Number(node.attrs.level),
            at,
          });
        return !node.isTextblock;
      });
      return found;
    },
  });
  const highest = Math.min(...headings.map(({ level }) => level));

  const jumpTo = (at: number) => {
    const heading = editor.view.nodeDOM(at);
    if (heading instanceof HTMLElement)
      heading.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  return (
    <nav aria-label={t`Outline`}>
      <p className="px-2 pb-1.5 text-xs font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Outline`}
      </p>
      {headings.length === 0 && (
        <p className="px-2 text-xs text-light-900 dark:text-dark-900">
          {t`Headings you add to the page are listed here.`}
        </p>
      )}
      {headings.map(({ text, level, at }) => (
        <button
          key={at}
          type="button"
          onClick={() => jumpTo(at)}
          title={text}
          style={{ paddingLeft: `${0.5 + (level - highest) * 0.75}rem` }}
          className="block w-full truncate rounded-[5px] py-1 pr-2 text-left text-[13px] text-light-950 outline-hidden hover:bg-light-200 hover:text-light-1000 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-950 dark:hover:bg-dark-300 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700"
        >
          {text}
        </button>
      ))}
    </nav>
  );
}
