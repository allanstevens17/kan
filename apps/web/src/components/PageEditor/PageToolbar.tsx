import type { Editor } from "@tiptap/react";
import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useEditorState } from "@tiptap/react";
import { useState } from "react";
import {
  HiChevronDown,
  HiH1,
  HiH2,
  HiH3,
  HiOutlineBold,
  HiOutlineChatBubbleLeftEllipsis,
  HiOutlineClipboardDocumentCheck,
  HiOutlineCodeBracket,
  HiOutlineItalic,
  HiOutlineLink,
  HiOutlineListBullet,
  HiOutlineNumberedList,
  HiOutlinePaperClip,
  HiOutlineQuestionMarkCircle,
  HiOutlineStrikethrough,
  HiOutlineTableCells,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import Button from "~/components/Button";
import {
  menuContentClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";

const buttonClass =
  "flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-[5px] px-1.5 text-light-950 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-950 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700";

function ToolbarButton({
  label,
  isActive,
  onClick,
  children,
}: {
  label: string;
  isActive?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={isActive}
      // Keeps the selection in the text.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={twMerge(
        buttonClass,
        isActive && "bg-light-300 text-light-1000 dark:bg-dark-400",
      )}
    >
      {children}
    </button>
  );
}

/** What someone typed as a web address, ready to link to. */
export const toHref = (address: string) => {
  const url = address.trim();
  if (!url || /^([a-z][a-z\d+.-]*:|[/#])/i.test(url)) return url;
  return /^[^\s/@]+@[^\s/@]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
};

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current = editor.getAttributes("link").href as string | undefined;
  const [address, setAddress] = useState(current ?? "");

  const save = (href: string) => {
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !current)
      chain
        .insertContent({
          type: "text",
          text: address.trim(),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    else chain.setLink({ href }).run();
    onDone();
  };

  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save(toHref(address));
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        editor.commands.focus();
        onDone();
      }}
    >
      <input
        autoFocus
        aria-label={t`Link address`}
        placeholder={t`Paste a link`}
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        className="h-8 min-w-0 flex-1 rounded-md border-0 bg-transparent px-2 text-sm text-neutral-900 ring-1 ring-light-600 ring-inset focus:ring-2 focus:ring-light-700 dark:text-dark-1000 dark:ring-dark-600 dark:focus:ring-dark-700"
      />
      {current && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => save("")}
        >
          {t`Remove link`}
        </Button>
      )}
      <Button size="sm" type="submit" disabled={!address.trim()}>
        {t`Link`}
      </Button>
    </form>
  );
}

function TableMenu({
  editor,
  inHeader,
}: {
  editor: Editor;
  /** A table in markdown always starts with its one header row. */
  inHeader: boolean;
}) {
  const run =
    (
      command:
        | "addRowBefore"
        | "addRowAfter"
        | "addColumnBefore"
        | "addColumnAfter"
        | "deleteRow"
        | "deleteColumn"
        | "deleteTable",
    ) =>
    () =>
      editor.chain().focus()[command]().run();
  const groups: { label: string; action: () => void; disabled?: boolean }[][] =
    [
      [
        {
          label: t`Add row above`,
          action: run("addRowBefore"),
          disabled: inHeader,
        },
        { label: t`Add row below`, action: run("addRowAfter") },
        { label: t`Add column before`, action: run("addColumnBefore") },
        { label: t`Add column after`, action: run("addColumnAfter") },
      ],
      [
        { label: t`Delete row`, action: run("deleteRow"), disabled: inHeader },
        { label: t`Delete column`, action: run("deleteColumn") },
        { label: t`Delete table`, action: run("deleteTable") },
      ],
    ];

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        className={twMerge(
          buttonClass,
          "bg-light-300 text-xs dark:bg-dark-400",
        )}
      >
        <HiOutlineTableCells className="h-4 w-4" aria-hidden="true" />
        {t`Table`}
        <HiChevronDown className="h-3 w-3" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className={menuContentClass}
        // Back to the text, not to the button.
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {groups.map((items, index) => (
          <div key={index}>
            {index > 0 && <div className={menuSeparatorClass} />}
            {items.map(({ label, action, disabled }) => (
              <DropdownMenu.Item
                key={label}
                disabled={disabled}
                onSelect={action}
                className={menuItemClass}
              >
                {label}
              </DropdownMenu.Item>
            ))}
          </div>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export const insertTable = (editor: Editor) =>
  editor
    .chain()
    .focus()
    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    .run();

export default function PageToolbar({
  editor,
  onAsk,
  onAttach,
}: {
  editor: Editor;
  /** Opens the form to ask a question where the cursor is. */
  onAsk?: () => void;
  /** Opens the file picker. */
  onAttach?: () => void;
}) {
  const [isLinking, setIsLinking] = useState(false);
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      h1: editor.isActive("heading", { level: 1 }),
      h2: editor.isActive("heading", { level: 2 }),
      h3: editor.isActive("heading", { level: 3 }),
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      strike: editor.isActive("strike"),
      code: editor.isActive("code"),
      link: editor.isActive("link"),
      bullets: editor.isActive("bulletList"),
      numbers: editor.isActive("orderedList"),
      tasks: editor.isActive("taskList"),
      quote: editor.isActive("blockquote"),
      table: editor.isActive("table"),
      tableHeader: editor.isActive("tableHeader"),
    }),
  });
  const chain = () => editor.chain().focus();
  const divider = (
    <span
      aria-hidden="true"
      className="mx-1 h-5 w-px shrink-0 bg-light-500 dark:bg-dark-500"
    />
  );
  const icon = "h-4 w-4";

  return (
    <div
      role="toolbar"
      aria-label={t`Formatting`}
      className="scrollbar-none flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
    >
      {isLinking ? (
        <LinkForm editor={editor} onDone={() => setIsLinking(false)} />
      ) : (
        <>
          {!active.table && (
            <>
              <ToolbarButton
                label={t`Heading 1`}
                isActive={active.h1}
                onClick={() => chain().toggleHeading({ level: 1 }).run()}
              >
                <HiH1 className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Heading 2`}
                isActive={active.h2}
                onClick={() => chain().toggleHeading({ level: 2 }).run()}
              >
                <HiH2 className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Heading 3`}
                isActive={active.h3}
                onClick={() => chain().toggleHeading({ level: 3 }).run()}
              >
                <HiH3 className={icon} />
              </ToolbarButton>
              {divider}
            </>
          )}
          <ToolbarButton
            label={t`Bold`}
            isActive={active.bold}
            onClick={() => chain().toggleBold().run()}
          >
            <HiOutlineBold className={icon} />
          </ToolbarButton>
          <ToolbarButton
            label={t`Italic`}
            isActive={active.italic}
            onClick={() => chain().toggleItalic().run()}
          >
            <HiOutlineItalic className={icon} />
          </ToolbarButton>
          <ToolbarButton
            label={t`Strikethrough`}
            isActive={active.strike}
            onClick={() => chain().toggleStrike().run()}
          >
            <HiOutlineStrikethrough className={icon} />
          </ToolbarButton>
          <ToolbarButton
            label={t`Code`}
            isActive={active.code}
            onClick={() => chain().toggleCode().run()}
          >
            <HiOutlineCodeBracket className={icon} />
          </ToolbarButton>
          <ToolbarButton
            label={t`Link`}
            isActive={active.link}
            onClick={() => setIsLinking(true)}
          >
            <HiOutlineLink className={icon} />
          </ToolbarButton>
          {divider}
          {/* A cell is one line of text, so none of these in a table. */}
          {active.table ? (
            <TableMenu editor={editor} inHeader={active.tableHeader} />
          ) : (
            <>
              <ToolbarButton
                label={t`Bullet List`}
                isActive={active.bullets}
                onClick={() => chain().toggleBulletList().run()}
              >
                <HiOutlineListBullet className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Ordered List`}
                isActive={active.numbers}
                onClick={() => chain().toggleOrderedList().run()}
              >
                <HiOutlineNumberedList className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Checklist`}
                isActive={active.tasks}
                onClick={() => chain().toggleTaskList().run()}
              >
                <HiOutlineClipboardDocumentCheck className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Blockquote`}
                isActive={active.quote}
                onClick={() => chain().toggleBlockquote().run()}
              >
                <HiOutlineChatBubbleLeftEllipsis className={icon} />
              </ToolbarButton>
              <ToolbarButton
                label={t`Table`}
                onClick={() => insertTable(editor)}
              >
                <HiOutlineTableCells className={icon} />
                <span className="text-xs font-medium">{t`Table`}</span>
              </ToolbarButton>
              {onAsk && (
                <ToolbarButton label={t`Ask a question`} onClick={onAsk}>
                  <HiOutlineQuestionMarkCircle className={icon} />
                  <span className="text-xs font-medium">{t`Question`}</span>
                </ToolbarButton>
              )}
            </>
          )}
          {onAttach && (
            <ToolbarButton label={t`Attach files`} onClick={onAttach}>
              <HiOutlinePaperClip className={icon} />
            </ToolbarButton>
          )}
        </>
      )}
    </div>
  );
}
