import type { Editor } from "@tiptap/core";
import { mergeAttributes, Node } from "@tiptap/core";

import { questionBlock, questionIdsIn } from "@kan/shared/questions";

import { insertBlock, keepNextTo } from "./blocks";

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
    Backspace: keepNextTo("question", "before"),
    Delete: keepNextTo("question", "after"),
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

/** Puts it where the cursor is, or after the list or table that is in. */
export const insertQuestion = (editor: Editor, publicId: string) =>
  insertBlock(editor, { type: "question", attrs: { publicId } });
