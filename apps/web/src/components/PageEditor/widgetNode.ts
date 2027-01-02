import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { mergeAttributes, Node } from "@tiptap/core";

import { insertBlock, keepNextTo } from "./blocks";

/**
 * Fork addition. A widget in a page's text. Its JSON is kept as it was written,
 * also when it can't be shown, so that opening a page never changes it.
 */
export const WidgetNode = Node.create({
  name: "widget",
  group: "block",
  atom: true,
  // Clicking in it must not select it: typing would then replace it.
  selectable: false,
  // Before a piece of code, which it otherwise looks like.
  priority: 200,

  addAttributes: () => ({ source: { default: "", rendered: false } }),

  parseHTML: () => [
    {
      tag: "pre",
      priority: 100,
      getAttrs: (element) => {
        const code = element.querySelector("code.language-widget");
        return code ? { source: code.textContent.replace(/\n$/, "") } : false;
      },
    },
  ],

  renderHTML: ({ node, HTMLAttributes }) => [
    "pre",
    mergeAttributes(HTMLAttributes),
    ["code", { class: "language-widget" }, String(node.attrs.source)],
  ],

  addKeyboardShortcuts: () => ({
    Backspace: keepNextTo("widget", "before"),
    Delete: keepNextTo("widget", "after"),
  }),

  addStorage: () => ({
    markdown: {
      serialize(
        state: {
          write: (text: string) => void;
          text: (text: string, escape?: boolean) => void;
          closeBlock: (n: unknown) => void;
        },
        node: { attrs: { source: string } },
      ) {
        state.write("```widget\n");
        state.text(`${node.attrs.source}\n\`\`\``, false);
        state.closeBlock(node);
      },
    },
  }),
});

/** Puts one where the cursor is, or after the list or table that is in. */
export const insertWidget = (editor: Editor, source: string) =>
  insertBlock(editor, { type: "widget", attrs: { source } });

/**
 * Changes the widget that has this text. The page can be another one by now,
 * with an agent's new numbers in it: then it changes nothing and says so.
 */
export const changeWidget = (
  editor: Editor,
  before: string,
  after: string,
): boolean => {
  if (editor.isDestroyed) return false;
  const places: number[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === "widget" && node.attrs.source === before)
      places.push(position);
  });
  const [place] = places;
  if (place === undefined) return false;
  editor.view.dispatch(
    editor.state.tr.setNodeAttribute(place, "source", after),
  );
  return true;
};

/** Trades places with what is above or under it, if there is anything. */
export const moveBlock = (
  editor: Editor,
  position: number,
  way: "up" | "down",
) => {
  const { doc } = editor.state;
  const $at = doc.resolve(position);
  const place = $at.index();
  const node = $at.parent.maybeChild(place);
  const other: ProseMirrorNode | null = $at.parent.maybeChild(
    way === "up" ? place - 1 : place + 1,
  );
  if (!node || !other) return;
  const from = way === "up" ? position - other.nodeSize : position;
  editor.view.dispatch(
    editor.state.tr.replaceWith(
      from,
      from + node.nodeSize + other.nodeSize,
      way === "up" ? [node, other] : [other, node],
    ),
  );
};
