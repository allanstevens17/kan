import type { DragEndEvent } from "@dnd-kit/core";
import { useRouter } from "next/router";
import {
  closestCenter,
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { t } from "@lingui/core/macro";
import * as ContextMenu from "@radix-ui/react-context-menu";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useEffect, useRef, useState } from "react";
import {
  HiOutlineDocumentDuplicate,
  HiOutlineEye,
  HiOutlineEyeSlash,
  HiOutlineLink,
  HiOutlinePencil,
  HiOutlinePlusSmall,
  HiOutlineTrash,
  HiOutlineWindow,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { BoardTab } from "../boardTabs";
import type { MenuEntry } from "~/components/MenuEntries";
import GitHubFilePicker from "~/components/GitHubFilePicker";
import MenuEntries from "~/components/MenuEntries";
import { menuContentClass, menuItemClass } from "~/components/menuStyles";
import Modal from "~/components/modal";
import TabLink, {
  isAdded,
  tabClass,
  TabIcon,
  tabName,
} from "~/components/TabLink";
import TabRow from "~/components/TabRow";
import { useModal } from "~/providers/modal";
import { tabUrl } from "../boardTabs";
import { MAX_TAB_NAME_LENGTH, useTabActions } from "../useTabActions";

const ADD_FILE = "ADD_GITHUB_TAB";

function NameInput({
  tab,
  onDone,
}: {
  tab: BoardTab;
  onDone: (name?: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  const [name, setName] = useState(tabName(tab));

  useEffect(() => {
    // After the menu that opened this has given up the focus.
    const timer = setTimeout(() => {
      input.current?.select();
      // A new tab comes last, which can be past the edge of the row.
      input.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => clearTimeout(timer);
  }, []);

  const finish = (next?: string) => {
    if (isDone.current) return;
    isDone.current = true;
    onDone(next);
  };

  return (
    <div className={tabClass(true)}>
      {!isAdded(tab) && (
        <span className="pl-2.5">
          <TabIcon type={tab.type} />
        </span>
      )}
      <input
        ref={input}
        aria-label={t`Tab name`}
        value={name}
        maxLength={MAX_TAB_NAME_LENGTH}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => finish(name)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") finish(name);
          if (event.key === "Escape") finish();
        }}
        style={{ width: `${Math.min(30, Math.max(8, name.length + 2))}ch` }}
        className={twMerge(
          "h-full border-0 bg-transparent py-0 pr-2.5 pl-2.5 text-sm font-medium focus:ring-0",
          !isAdded(tab) && "pl-1.5",
        )}
      />
    </div>
  );
}

function SortableTab({
  tab,
  href,
  isOpen,
  menu,
}: {
  tab: BoardTab;
  href: string;
  isOpen: boolean;
  /** Without it, the browser's own menu opens. */
  menu?: MenuEntry[][];
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: tab.publicId });

  return (
    <ContextMenu.Root modal={false}>
      {/* A right-click, or on a touch screen pressing and holding. */}
      <ContextMenu.Trigger asChild disabled={!menu}>
        <div
          ref={setNodeRef}
          {...listeners}
          style={{ transform: CSS.Translate.toString(transform), transition }}
          className={twMerge(
            tabClass(isOpen),
            "data-[state=open]:bg-light-200 dark:data-[state=open]:bg-dark-200",
            isDragging && "z-10 opacity-80",
          )}
        >
          <TabLink
            type={tab.type}
            name={tabName(tab)}
            href={href}
            isOpen={isOpen}
          />
        </div>
      </ContextMenu.Trigger>
      {menu && (
        <ContextMenu.Portal>
          <ContextMenu.Content
            collisionPadding={8}
            className={menuContentClass}
            onKeyDown={(event) => event.stopPropagation()}
            onEscapeKeyDown={(event) => event.stopPropagation()}
          >
            <MenuEntries
              items={menu}
              Item={ContextMenu.Item}
              Separator={ContextMenu.Separator}
            />
          </ContextMenu.Content>
        </ContextMenu.Portal>
      )}
    </ContextMenu.Root>
  );
}

/** Fork addition. What a board holds: its lists, its calendar and its pages. */
export default function BoardTabs({
  boardPublicId,
  tabs,
  openTabId,
  canEdit,
  filesFrom,
  isPublicBoard,
  isTemplate,
}: {
  boardPublicId: string;
  tabs: BoardTab[];
  openTabId: string | undefined;
  canEdit: boolean;
  /** The workspace to add files on GitHub from, for who may do that. */
  filesFrom?: string;
  isPublicBoard: boolean;
  isTemplate: boolean;
}) {
  const router = useRouter();
  const actions = useTabActions({
    boardPublicId,
    tabs,
    openTabId,
    isTemplate,
  });
  const { openModal, isOpen, modalContentType } = useModal();
  const [renaming, setRenaming] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A quick swipe scrolls the row. Holding still longer opens the menu.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  // Letting go of a tab is a click on its link too. dnd-kit keeps that click
  // from Next, so without this the browser would load the whole page again.
  const ignoreClick = useRef((event: MouseEvent) => event.preventDefault());
  const holdClicks = () =>
    window.addEventListener("click", ignoreClick.current, true);
  const releaseClicks = () =>
    setTimeout(() =>
      window.removeEventListener("click", ignoreClick.current, true),
    );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    releaseClicks();
    const indexOf = (id: unknown) =>
      tabs.findIndex(({ publicId }) => publicId === id);
    if (over) actions.move(indexOf(active.id), indexOf(over.id));
  };

  const menu = (tab: BoardTab): MenuEntry[][] => [
    [
      ...(tab.type !== "tasks"
        ? [
            {
              label: t`Rename`,
              icon: <HiOutlinePencil />,
              action: () => setRenaming(tab.publicId),
            },
          ]
        : []),
      {
        label: t`Set as default`,
        icon: <HiOutlineWindow />,
        disabled: actions.isDefault(tab),
        action: () => actions.setDefault(tab),
      },
      ...(tab.type === "page"
        ? [
            {
              label: t`Make a copy`,
              icon: <HiOutlineDocumentDuplicate />,
              action: () => void actions.duplicate(tab),
            },
          ]
        : []),
      {
        label: t`Copy link`,
        icon: <HiOutlineLink />,
        action: () => void actions.copyLink(tab),
      },
      ...(tab.type === "page" && (isPublicBoard || tab.isPublic)
        ? [
            {
              label: tab.isPublic
                ? t`Hide from visitors`
                : t`Show to visitors of this board`,
              icon: tab.isPublic ? <HiOutlineEyeSlash /> : <HiOutlineEye />,
              action: () => actions.setPublic(tab, !tab.isPublic),
            },
          ]
        : []),
    ],
    isAdded(tab)
      ? [
          {
            label: t`Remove`,
            icon: <HiOutlineTrash />,
            isDanger: true,
            action: () => actions.remove(tab),
          },
        ]
      : [],
  ];

  return (
    <TabRow
      openTabId={openTabId}
      after={
        canEdit && (
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger
              aria-label={t`Add a tab`}
              title={t`Add a tab`}
              className={twMerge(
                tabClass(false),
                "w-8 justify-center outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700",
              )}
            >
              <HiOutlinePlusSmall className="h-5 w-5" aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              collisionPadding={8}
              className={twMerge(menuContentClass, "w-64")}
              // The new tab's name has it.
              onCloseAutoFocus={(event) => event.preventDefault()}
              onKeyDown={(event) => event.stopPropagation()}
              onEscapeKeyDown={(event) => event.stopPropagation()}
            >
              <DropdownMenu.Item
                onSelect={() => actions.addPage(setRenaming)}
                className={twMerge(menuItemClass, "items-start gap-2.5 py-2")}
              >
                <TabIcon type="page" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="block font-medium">{t`Page`}</span>
                  <span className="block text-[11px] text-light-900 dark:text-dark-900">
                    {t`Text, tables and links`}
                  </span>
                </span>
              </DropdownMenu.Item>
              {filesFrom && (
                <DropdownMenu.Item
                  onSelect={() => openModal(ADD_FILE)}
                  className={twMerge(menuItemClass, "items-start gap-2.5 py-2")}
                >
                  <TabIcon type="file" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <span className="block font-medium">{t`GitHub file`}</span>
                    <span className="block text-[11px] text-light-900 dark:text-dark-900">
                      {t`Markdown or text, read-only`}
                    </span>
                  </span>
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )
      }
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={holdClicks}
        onDragCancel={releaseClicks}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={tabs.map(({ publicId }) => publicId)}
          strategy={horizontalListSortingStrategy}
          disabled={!canEdit}
        >
          {tabs.map((tab) =>
            renaming === tab.publicId ? (
              <NameInput
                key={tab.publicId}
                tab={tab}
                onDone={(name) => {
                  setRenaming(null);
                  const next = name?.trim();
                  if (next && next !== tabName(tab)) actions.rename(tab, next);
                }}
              />
            ) : (
              <SortableTab
                key={tab.publicId}
                tab={tab}
                href={tabUrl(router.asPath, tabs, tab.publicId)}
                isOpen={tab.publicId === openTabId}
                menu={canEdit ? menu(tab) : undefined}
              />
            ),
          )}
        </SortableContext>
      </DndContext>
      {filesFrom && (
        <Modal
          modalSize="md"
          isVisible={isOpen && modalContentType === ADD_FILE}
        >
          <GitHubFilePicker
            workspacePublicId={filesFrom}
            onPick={actions.addFile}
          />
        </Modal>
      )}
    </TabRow>
  );
}
