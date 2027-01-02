import type { AnyExtension, NodeViewRenderer } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type MarkdownIt from "markdown-it";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { TableMap } from "@tiptap/pm/tables";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "tiptap-markdown";

import { QuestionNode } from "./questionNode";
import { WidgetNode } from "./widgetNode";

// Fork addition. What a page can hold, and how each part is kept as markdown.
// Everything here has to survive being saved and opened again.

/** The part of prosemirror-markdown's serializer state used here. */
interface MarkdownState {
  out: string;
  inTable?: boolean;
  inAutolink?: boolean;
  write: (text?: string) => void;
  text: (text: string, escape?: boolean) => void;
  renderInline: (parent: ProseMirrorNode, fromBlockStart?: boolean) => void;
  ensureNewLine: () => void;
  closeBlock: (node: ProseMirrorNode) => void;
}

/** Changes what was written since `start`. */
function rewrite(
  state: MarkdownState,
  start: number,
  change: (text: string) => string,
) {
  state.out = state.out.slice(0, start) + change(state.out.slice(start));
}

const text = {
  serialize(state: MarkdownState, node: ProseMirrorNode) {
    if (state.inAutolink) return state.text(node.text ?? "", false);
    state.write();
    const start = state.out.length;
    state.text(node.text ?? "");
    // Typed, not meant as markup.
    rewrite(state, start, (written) =>
      written
        .replace(/&(?=#?\w+;)/g, "&amp;")
        .replace(/<(?=[a-z/!?])/gi, "\\<"),
    );
  },
};

const hardBreak = {
  serialize(
    state: MarkdownState,
    node: ProseMirrorNode,
    parent: ProseMirrorNode,
    index: number,
  ) {
    for (let i = index + 1; i < parent.childCount; i++)
      if (parent.child(i).type !== node.type) {
        // A table row and a heading have to stay on one line.
        const oneLine = state.inTable || parent.type.name === "heading";
        state.write(oneLine ? "<br>" : "\\\n");
        return;
      }
  },
};

const prepared = new WeakSet<MarkdownIt>();

const table = {
  serialize(state: MarkdownState, node: ProseMirrorNode) {
    const map = TableMap.get(node);
    const alignments = Array.from({ length: map.width }, (_, column) => {
      const align = node.nodeAt(map.map[column] ?? 0)?.attrs.align as unknown;
      if (align === "center") return ":---:";
      if (align === "right") return "---:";
      return align === "left" ? ":---" : "---";
    });
    const written = new Set<number>();
    state.inTable = true;
    for (let row = 0; row < map.height; row++) {
      state.write("|");
      for (let column = 0; column < map.width; column++) {
        state.out += " ";
        const position = map.map[row * map.width + column] ?? 0;
        // Markdown has no merged cells: the text goes in the first of them.
        if (!written.has(position)) {
          written.add(position);
          const start = state.out.length;
          node.nodeAt(position)?.forEach((paragraph, _offset, index) => {
            if (index) state.out += "<br>";
            state.renderInline(paragraph, false);
          });
          rewrite(state, start, (cell) =>
            cell.replace(/\n/g, " ").replace(/\|/g, "\\|").trim(),
          );
        }
        state.out += " |";
      }
      state.ensureNewLine();
      if (row === 0) {
        state.write(`| ${alignments.join(" | ")} |`);
        state.ensureNewLine();
      }
    }
    state.inTable = false;
    state.closeBlock(node);
  },
  parse: {
    // Runs before every parse, on the same parser.
    setup(markdown: MarkdownIt) {
      if (prepared.has(markdown)) return;
      prepared.add(markdown);
      // Only whole addresses: "README.md" isn't a website.
      markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
      // The only HTML there is: a new line within a table cell.
      markdown.inline.ruler.before("html_inline", "br", (state, silent) => {
        const tag = /^<br\s*\/?>/i.exec(
          state.src.slice(state.pos, state.posMax),
        );
        if (!tag) return false;
        if (!silent) state.push("hardbreak", "br", 0);
        state.pos += tag[0].length;
        return true;
      });
    },
  },
};

const keptAs = (extension: AnyExtension, markdown: object) =>
  extension.extend({
    addStorage() {
      const parent = this.parent as (() => object) | undefined;
      return { ...parent?.(), markdown };
    },
  });

const PageStarterKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) => {
      if (extension.name === "text") return keptAs(extension, text);
      if (extension.name === "hardBreak") return keptAs(extension, hardBreak);
      return extension;
    });
  },
});

// A cell is one line of markdown, so no lists or headings in it.
const cell = { content: "paragraph+" };

export const pageExtensions = (
  /** Without them, a question or widget is only the block that stands for it. */
  views?: { question: NodeViewRenderer; widget: NodeViewRenderer },
): AnyExtension[] => [
  PageStarterKit.configure({ link: false, underline: false }),
  Link.configure({
    openOnClick: true,
    HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
    autolink: true,
    shouldAutoLink: (url) => /^https?:\/\//.test(url),
    linkOnPaste: true,
  }),
  // One item right under the other, like the other lists.
  TaskList.extend({
    addAttributes: () => ({ tight: { default: true, rendered: false } }),
  }),
  TaskItem.configure({ nested: true }),
  Image.configure({ allowBase64: false }),
  keptAs(Table.configure({ renderWrapper: true }), table),
  TableRow,
  TableHeader.extend(cell),
  TableCell.extend(cell),
  views
    ? QuestionNode.extend({ addNodeView: () => views.question })
    : QuestionNode,
  views ? WidgetNode.extend({ addNodeView: () => views.widget }) : WidgetNode,
  Markdown.configure({
    html: false,
    linkify: true,
    transformPastedText: true,
  }),
];

/** What is in the editor, as markdown. */
export const pageMarkdown = (editor: { storage: unknown }) =>
  (editor.storage as { markdown: { getMarkdown: () => string } }).markdown
    .getMarkdown()
    .trimEnd();
