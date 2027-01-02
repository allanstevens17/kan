import type { Editor } from "@tiptap/core";
import { mergeAttributes, Node } from "@tiptap/core";

import { questionBlock, questionIdsIn } from "@kan/shared/questions";

const idFrom = (element: HTMLElement) => {
  const code = element.querySelector("code.language-question");
  return questionIdsIn(
    `\`\`\`question\n${code?.textContent.trim() ?? ""}\n\`\`\``,
  )[0];
};

/**
 * Fork addition. A question in a page's text. In the markdown there is only a
 * block with its ID: what it asks and what was answered isn't the page's.
 */
export const QuestionNode = Node.create({
  name: "question",
  group: "block",
  atom: true,
  // Clicking beside a button must not select it: typing would then replace it.
  selectable: false,
  // Before a piece of code, which it otherwise looks like.
  priority: 200,

  addAttributes: () => ({ publicId: { default: null, rendered: false } }),

  parseHTML: () => [
    {
      tag: "pre",
      priority: 100,
      getAttrs: (element) => {
        const publicId = idFrom(element);
        return publicId ? { publicId } : false;
      },
    },
  ],

  renderHTML: ({ node, HTMLAttributes }) => [
    "pre",
    mergeAttributes(HTMLAttributes),
    ["code", { class: "language-question" }, String(node.attrs.publicId)],
  ],

  addKeyboardShortcuts: () => ({
    Backspace: keepNextTo("before"),
    Delete: keepNextTo("after"),
  }),

  addStorage: () => ({
    markdown: {
      serialize(
        state: {
          write: (text: string) => void;
          closeBlock: (n: unknown) => void;
        },
        node: { attrs: { publicId: string } },
      ) {
        state.write(questionBlock(node.attrs.publicId));
        state.closeBlock(node);
      },
    },
  }),
});

/**
 * For a key that deletes towards a question: takes only an empty line, and
 * leaves the question. That goes with its own menu, which also withdraws it.
 */
const keepNextTo =
  (side: "before" | "after") =>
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
    if (neighbor?.type.name !== "question") return false;
    if (!$from.parent.content.size && editor.state.doc.childCount > 1)
      editor.commands.deleteRange({
        from: $from.before(1),
        to: $from.after(1),
      });
    return true;
  };

/** Puts it where the cursor is, or after the list or table that is in. */
export const insertQuestion = (editor: Editor, publicId: string) => {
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
      { type: "question", attrs: { publicId } },
    )
    .run();
};
