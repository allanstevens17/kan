import type { Editor as TiptapEditor } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useRef } from "react";
import {
  HiOutlineClipboardDocumentCheck,
  HiOutlineGlobeAlt,
  HiOutlineMinus,
  HiOutlinePhoto,
  HiOutlineQuestionMarkCircle,
  HiOutlineTableCells,
  HiOutlineViewColumns,
} from "react-icons/hi2";

import type { SlashCommandItem } from "~/components/Editor";
import {
  filterSlashCommandItems,
  getCommandItems,
  SlashCommands,
} from "~/components/Editor";
import { ownLinkProps } from "~/utils/ownLinks";
import { pageExtensions, pageMarkdown } from "./pageExtensions";
import { insertTable } from "./PageToolbar";
import { questionView } from "./QuestionView";
import { widgetView } from "./WidgetView";

/** What can be added with a form, where the cursor is. */
export type PageAddition = "media" | "embed" | "cards";

const commandItems = (
  onAsk?: () => void,
  onAdd?: (what: PageAddition) => void,
): SlashCommandItem[] => [
  {
    title: t`Table`,
    icon: <HiOutlineTableCells />,
    command: ({ editor }) => insertTable(editor),
  },
  ...(onAsk
    ? [
        {
          title: t`Question`,
          icon: <HiOutlineQuestionMarkCircle />,
          command: onAsk,
        },
      ]
    : []),
  ...(onAdd
    ? [
        {
          title: t`Picture, video or sound`,
          icon: <HiOutlinePhoto />,
          command: () => onAdd("media"),
        },
        {
          title: t`Website or video link`,
          icon: <HiOutlineGlobeAlt />,
          command: () => onAdd("embed"),
        },
        {
          title: t`Cards from a board`,
          icon: <HiOutlineViewColumns />,
          command: () => onAdd("cards"),
        },
      ]
    : []),
  ...getCommandItems(false),
  {
    title: t`Checklist`,
    icon: <HiOutlineClipboardDocumentCheck />,
    command: ({ editor }) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    title: t`Divider`,
    icon: <HiOutlineMinus />,
    command: ({ editor }) => editor.chain().focus().setHorizontalRule().run(),
  },
];

/**
 * Fork addition. A page's text, kept as markdown. Without `onChange` it can
 * only be read.
 */
export default function PageEditor({
  content,
  onChange,
  onBlur,
  onReady,
  onAsk,
  onAdd,
  label,
  isCompact = false,
}: {
  content: string;
  onChange?: (markdown: string) => void;
  onBlur?: () => void;
  /** With the editor, for what goes around the text, and null once it's gone. */
  onReady?: (editor: TiptapEditor | null) => void;
  /** Opens the form to ask a question where the cursor is. */
  onAsk?: () => void;
  onAdd?: (what: PageAddition) => void;
  label: string;
  /** As high as its text, for what can only be read. */
  isCompact?: boolean;
}) {
  const canEdit = !!onChange;
  const callbacks = useRef({ onChange, onBlur, onReady, onAsk, onAdd });
  useEffect(() => {
    callbacks.current = { onChange, onBlur, onReady, onAsk, onAdd };
  });
  // What was last put in or reported, and what the editor makes of it. They
  // can differ, as the same text can be written in several ways.
  const shown = useRef({ content, markdown: "" });

  // Null on the first render despite the types
  const editor = useEditor(
    {
      extensions: [
        ...pageExtensions({ question: questionView, widget: widgetView }),
        Placeholder.configure({
          placeholder: t`Write something, or type / to add a table, heading or list`,
        }),
        SlashCommands.configure({
          suggestion: {
            char: "/",
            startOfLine: true,
            items: ({ query }: { query: string }) =>
              filterSlashCommandItems(
                commandItems(
                  callbacks.current.onAsk &&
                    (() => callbacks.current.onAsk?.()),
                  callbacks.current.onAdd &&
                    ((what) => callbacks.current.onAdd?.(what)),
                ),
                query,
              ),
          },
        }),
      ],
      content,
      editable: canEdit,
      injectCSS: false,
      editorProps: {
        ...ownLinkProps,
        attributes: {
          class: `${isCompact ? "" : "min-h-[40vh]"} outline-hidden focus:outline-hidden`,
          "aria-label": label,
        },
      },
      onCreate: ({ editor }) => {
        shown.current.markdown = pageMarkdown(editor);
      },
      onUpdate: ({ editor }) => {
        const markdown = pageMarkdown(editor);
        if (markdown === shown.current.markdown) return;
        shown.current = { content: markdown, markdown };
        callbacks.current.onChange?.(markdown);
      },
      onBlur: () => callbacks.current.onBlur?.(),
    },
    [],
  ) as TiptapEditor | null;

  useEffect(() => {
    if (!editor || content === shown.current.content) return;
    const { from } = editor.state.selection;
    editor
      .chain()
      .setMeta("addToHistory", false)
      .setContent(content, { emitUpdate: false })
      .setTextSelection(from)
      .run();
    shown.current = { content, markdown: pageMarkdown(editor) };
  }, [content, editor]);

  useEffect(() => {
    callbacks.current.onReady?.(editor);
    return () => callbacks.current.onReady?.(null);
  }, [editor]);

  // The right to edit may load after the page.
  useEffect(() => {
    if (editor && editor.isEditable !== canEdit) editor.setEditable(canEdit);
  }, [editor, canEdit]);

  return (
    <EditorContent
      editor={editor}
      className="page-content prose prose-sm max-w-none dark:prose-invert"
    />
  );
}
