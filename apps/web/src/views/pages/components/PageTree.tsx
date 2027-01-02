import type { DragEndEvent, DragMoveEvent } from "@dnd-kit/core";
import Link from "next/link";
import {
  closestCenter,
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { useEffect, useRef, useState } from "react";
import { FaGithub } from "react-icons/fa";
import {
  HiChevronRight,
  HiEllipsisHorizontal,
  HiOutlinePlusSmall,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { Place, Row, TreePage } from "../tree";
import type { MenuEntry } from "~/components/MenuEntries";
import AddPageMenu from "~/components/AddPageMenu";
import Dropdown from "~/components/Dropdown";
import MenuEntries from "~/components/MenuEntries";
import { menuContentClass } from "~/components/menuStyles";
import { tabName } from "~/components/TabLink";
import { PAGES_URL } from "~/utils/pageUrl";
import { MAX_TAB_NAME_LENGTH } from "~/views/board/boardTabs";
import { placeAt, toRows } from "../tree";

const INDENT_PX = 16;
/** So far sideways is meant, and not a hand that isn't steady. */
const LEVEL_PX = 28;

const rowClass =
  "group/row relative flex h-8 items-center rounded-md pr-1 text-sm";
const focusClass =
  "outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700";
/** Where nothing can hover, they are always there. */
const rowButtonClass = twMerge(
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-light-900 hover:bg-light-400 md:opacity-0 md:group-hover/row:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100 dark:text-dark-900 dark:hover:bg-dark-400",
  focusClass,
);

const indentOf = (depth: number) => ({ paddingLeft: depth * INDENT_PX });

function NameInput({
  page,
  depth,
  onDone,
}: {
  page: TreePage;
  depth: number;
  onDone: (name?: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  const [name, setName] = useState(tabName(page));

  useEffect(() => {
    // After the menu that opened this has given up the focus.
    const timer = setTimeout(() => {
      input.current?.select();
      input.current?.scrollIntoView({ block: "nearest" });
    });
    return () => clearTimeout(timer);
  }, []);

  const finish = (next?: string) => {
    if (isDone.current) return;
    isDone.current = true;
    onDone(next);
  };

  return (
    <li style={indentOf(depth)}>
      <input
        ref={input}
        aria-label={t`Page name`}
        value={name}
        maxLength={MAX_TAB_NAME_LENGTH}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => finish(name)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") finish(name);
          if (event.key === "Escape") finish();
        }}
        className="h-8 w-full rounded-md border-0 bg-light-50 py-0 pr-2 pl-6 text-base text-light-1000 ring-1 ring-light-700 ring-inset focus:ring-2 focus:ring-light-700 md:text-sm dark:bg-dark-50 dark:text-dark-1000 dark:ring-dark-700 dark:focus:ring-dark-700"
      />
    </li>
  );
}

interface TreeRowProps {
  row: Row;
  isOpen: boolean;
  isFolded: boolean;
  onFold: () => void;
  onChoose: () => void;
  /** Without the right to change the tree, the browser's own menu opens. */
  edit?: {
    menu: MenuEntry[][];
    onAddPage: () => void;
    onAddFile?: () => void;
  };
}

function TreeRow({
  row: { page, depth, hasSubpages },
  isOpen,
  isFolded,
  onFold,
  onChoose,
  edit,
}: TreeRowProps) {
  const name = tabName(page);
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: page.publicId });

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      }}
      className={isDragging ? "relative z-10 opacity-80" : undefined}
    >
      <ContextMenu.Root modal={false}>
        <ContextMenu.Trigger asChild disabled={!edit}>
          <div
            {...listeners}
            style={indentOf(depth)}
            className={twMerge(
              rowClass,
              isOpen
                ? "bg-light-300 font-medium text-light-1000 dark:bg-dark-300 dark:text-dark-1000"
                : "text-light-950 hover:bg-light-200 hover:text-light-1000 data-[state=open]:bg-light-200 dark:text-dark-950 dark:hover:bg-dark-200 dark:hover:text-dark-1000 dark:data-[state=open]:bg-dark-200",
              isDragging && "bg-light-200 dark:bg-dark-200",
            )}
          >
            {hasSubpages ? (
              <button
                type="button"
                aria-expanded={!isFolded}
                aria-label={
                  isFolded
                    ? t`Show the pages under ${name}`
                    : t`Hide the pages under ${name}`
                }
                onClick={onFold}
                className={twMerge(
                  "flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-light-900 hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000",
                  focusClass,
                )}
              >
                <HiChevronRight
                  className={twMerge(
                    "h-3.5 w-3.5 transition-transform",
                    !isFolded && "rotate-90",
                  )}
                  aria-hidden="true"
                />
              </button>
            ) : (
              <span className="w-6 shrink-0" />
            )}
            <Link
              href={`${PAGES_URL}/${page.publicId}`}
              draggable={false}
              title={name}
              aria-current={isOpen ? "page" : undefined}
              onClick={onChoose}
              className={twMerge(
                "flex h-full min-w-0 flex-1 items-center gap-2 rounded-md",
                focusClass,
              )}
            >
              <span className="truncate">{name}</span>
              {page.type === "file" && (
                <FaGithub
                  className="h-3 w-3 shrink-0 text-light-900 dark:text-dark-900"
                  aria-label={t`On GitHub`}
                />
              )}
            </Link>
            {edit && (
              <>
                <Dropdown
                  items={edit.menu}
                  ariaLabel={t`Options for ${name}`}
                  buttonClassName={rowButtonClass}
                >
                  <HiEllipsisHorizontal className="h-4 w-4" />
                </Dropdown>
                <AddPageMenu
                  label={t`Add a page under ${name}`}
                  className={rowButtonClass}
                  onAddPage={edit.onAddPage}
                  onAddFile={edit.onAddFile}
                >
                  <HiOutlinePlusSmall className="h-4 w-4" aria-hidden="true" />
                </AddPageMenu>
              </>
            )}
          </div>
        </ContextMenu.Trigger>
        {edit && (
          <ContextMenu.Portal>
            <ContextMenu.Content
              collisionPadding={8}
              className={menuContentClass}
              onKeyDown={(event) => event.stopPropagation()}
              onEscapeKeyDown={(event) => event.stopPropagation()}
            >
              <MenuEntries
                items={edit.menu}
                Item={ContextMenu.Item}
                Separator={ContextMenu.Separator}
              />
            </ContextMenu.Content>
          </ContextMenu.Portal>
        )}
      </ContextMenu.Root>
    </li>
  );
}

/** Fork addition. The pages of a workspace: choose one, or put them in order. */
export default function PageTree({
  pages,
  openPageId,
  isFolded,
  onFold,
  renaming,
  onRename,
  onChoose,
  onMove,
  edit,
}: {
  pages: TreePage[];
  openPageId: string | undefined;
  isFolded: (publicId: string) => boolean;
  onFold: (publicId: string, isFolded: boolean) => void;
  /** The page whose name is being typed. */
  renaming: string | null;
  onRename: (page: TreePage, name?: string) => void;
  onChoose: () => void;
  onMove: (page: TreePage, place: Place) => void;
  /** What can be done to a page, for who may change the tree. */
  edit?: (page: TreePage) => NonNullable<TreeRowProps["edit"]>;
}) {
  const [drag, setDrag] = useState<{
    id: string;
    over: string;
    levels: number;
  } | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A quick swipe scrolls. Holding still longer opens the menu.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  // What is under a page moves along, so it is out of the way meanwhile.
  const isHiding = (id: string) => id === drag?.id || isFolded(id);
  const rows = toRows(pages, isHiding);
  const place =
    drag && placeAt(rows, drag.id, drag.over, drag.levels, isHiding);

  // Letting go of a row is a click on its link too. dnd-kit keeps that click
  // from Next, so without this the browser would load the whole page again.
  const ignoreClick = useRef((event: MouseEvent) => event.preventDefault());
  const end = () => {
    setDrag(null);
    setTimeout(() =>
      window.removeEventListener("click", ignoreClick.current, true),
    );
  };
  const follow = ({ active, over, delta }: DragMoveEvent | DragEndEvent) => ({
    id: String(active.id),
    over: String(over?.id ?? active.id),
    levels: Math.trunc(delta.x / LEVEL_PX),
  });

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => {
        window.addEventListener("click", ignoreClick.current, true);
        const id = String(active.id);
        setDrag({ id, over: id, levels: 0 });
      }}
      onDragMove={(event) =>
        setDrag((before) => {
          const now = follow(event);
          return before?.over === now.over && before.levels === now.levels
            ? before
            : now;
        })
      }
      onDragCancel={end}
      onDragEnd={(event) => {
        const { id, over, levels } = follow(event);
        const page = pages.find(({ publicId }) => publicId === id);
        const to = placeAt(rows, id, over, levels, isHiding);
        end();
        if (page && to) onMove(page, to);
      }}
    >
      <SortableContext
        items={rows.map(({ page }) => page.publicId)}
        strategy={verticalListSortingStrategy}
        disabled={!edit}
      >
        <ul role="list" className="space-y-px">
          {rows.map((row) => {
            const { page } = row;
            const { publicId } = page;
            return renaming === publicId ? (
              <NameInput
                key={publicId}
                page={page}
                depth={row.depth}
                onDone={(name) => onRename(page, name)}
              />
            ) : (
              <TreeRow
                key={publicId}
                // Where it would land shows in how far it is moved in.
                row={
                  drag?.id === publicId && place
                    ? { ...row, depth: place.depth }
                    : row
                }
                isOpen={publicId === openPageId}
                isFolded={isHiding(publicId)}
                onFold={() => onFold(publicId, !isFolded(publicId))}
                onChoose={onChoose}
                edit={edit?.(page)}
              />
            );
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
