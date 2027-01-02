import type { Editor, JSONContent } from "@tiptap/core";

// Fork addition: what questions and widgets in a page's text have in common.

/**
 * For a key that deletes towards a block: takes only an empty line, and leaves
 * the block. That goes with its own menu.
 */
export const keepNextTo =
  (name: string, side: "before" | "after") =>
  ({ editor }: { editor: Editor }) => {
    const { empty, $from } = editor.state.selection;
    const isAtEdge =
      side === "before"
        ? $from.parentOffset === 0
        : $from.parentOffset === $from.parent.content.size;
    if (!empty || !isAtEdge || $from.depth !== 1) return false;
    const place = $from.index(0);
    const neighbor = editor.state.doc.maybeChild(
      side === "before" ? place - 1 : place + 1,
    );
    if (neighbor?.type.name !== name) return false;
    if (!$from.parent.content.size && editor.state.doc.childCount > 1)
      editor.commands.deleteRange({
        from: $from.before(1),
        to: $from.after(1),
      });
    return true;
  };

/** Puts it where the cursor is, or after the list or table that is in. */
export const insertBlock = (editor: Editor, block: JSONContent) => {
  const { $from } = editor.state.selection;
  const isOnEmptyLine = $from.depth === 1 && !$from.parent.content.size;
  editor
    .chain()
    .focus()
    .insertContentAt(
      $from.depth
        ? {
            from: isOnEmptyLine ? $from.before(1) : $from.after(1),
            to: $from.after(1),
          }
        : $from.pos,
      block,
    )
    .run();
};
