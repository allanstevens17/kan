import Link from "next/link";
import { useRouter } from "next/router";
import { Menu, Transition } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { Fragment, useState } from "react";
import {
  HiCheck,
  HiChevronDown,
  HiOutlineSquares2X2,
  HiPlus,
  HiStar,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useGetBoards } from "@kan/api-client/hooks";

import type { KeyboardShortcut } from "~/providers/keyboard-shortcuts";
import LottieIcon from "~/components/LottieIcon";
import {
  menuContentClass,
  menuIconClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";
import Modal from "~/components/modal";
import { useAreas } from "~/hooks/useForYou";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { usePermissions } from "~/hooks/usePermissions";
import { useSidebarBoardsOpen } from "~/hooks/useSidebarBoardsOpen";
import { useKeyboardShortcut } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import { loadsBackground } from "~/utils/loadBackground";
import { NewBoardForm } from "~/views/boards/components/NewBoardForm";

// Not "NEW_BOARD": the boards and templates pages show their own form for that.
const NEW_BOARD_MODAL = "NEW_BOARD_FROM_MENU";

const listItemClass =
  "flex h-8 w-full items-center gap-2 rounded-md pr-2 pl-[38px] text-left text-[13px] text-neutral-600 hover:bg-light-200 hover:text-light-1000 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-800 focus-visible:ring-inset dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-900";
const currentItemClass =
  "bg-light-200 text-light-1000 dark:bg-dark-200 dark:text-dark-1000";

// Fork addition: the navigation's Boards entry, opening straight onto a board.
// Where there is room the boards are listed below it and stay there until they
// are folded away again; in the narrow navigation they are a menu.
export default function BoardMenu({
  json,
  isCollapsed = false,
  onCloseSideNav,
  keyboardShortcut,
}: {
  json: object;
  isCollapsed?: boolean;
  onCloseSideNav?: () => void;
  keyboardShortcut: KeyboardShortcut;
}) {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const { openModal, isOpen, modalContentType } = useModal();
  const { canCreateBoard } = usePermissions();
  const isMobile = useIsMobile();
  const { keys: shortcutKeys } = useKeyboardShortcut(keyboardShortcut);
  const [isHovered, setIsHovered] = useState(false);
  const [index, setIndex] = useState(0);

  // The same request as the boards page, so the two share a cached answer.
  const { data: boards } = useGetBoards(
    workspace.publicId,
    { type: "regular", archived: "false" },
    {
      query: {
        enabled: !!workspace.publicId,
        select: (res) => res.data.results,
      },
    },
  );

  // Someone's own area has an entry of its own.
  const { current: openArea } = useAreas();
  const isCurrent = router.pathname.startsWith("/boards") && !openArea;
  const currentBoardId = isCurrent
    ? [router.query.boardId].flat()[0]
    : undefined;

  const [isListOpen, setIsListOpen] = useSidebarBoardsOpen();
  const isList = !isCollapsed || isMobile;
  // An open list marks the board itself.
  const isButtonCurrent = isCurrent && !(isList && isListOpen);

  const closeSideNav = () => {
    if (isMobile) onCloseSideNav?.();
  };

  const onMouseEnter = () => {
    setIsHovered(true);
    setIndex((index) => index + 1);
  };
  const buttonClass = twMerge(
    "group flex h-[34px] w-full items-center justify-between rounded-md p-1.5 text-sm leading-6 font-normal hover:bg-light-200 hover:text-light-1000 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-800 dark:hover:bg-dark-200 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-900",
    isCollapsed && "md:justify-center",
    isButtonCurrent
      ? "bg-light-200 text-light-1000 dark:bg-dark-200 dark:text-dark-1000"
      : "text-neutral-600 dark:bg-dark-100 dark:text-dark-900",
  );
  const buttonContent = (
    <>
      <span
        className={twMerge(
          "flex items-center gap-x-3",
          isCollapsed && "md:gap-x-0",
        )}
      >
        <LottieIcon index={index} json={json} isPlaying={isHovered} />
        <span className={twMerge(isCollapsed && "md:hidden")}>{t`Boards`}</span>
      </span>
      <HiChevronDown
        className={twMerge(
          "mr-1 h-3.5 w-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180",
          isCollapsed && "md:hidden",
        )}
        aria-hidden="true"
      />
    </>
  );
  const newBoard = () => {
    closeSideNav();
    openModal(NEW_BOARD_MODAL);
  };

  return (
    <>
      {isList ? (
        <div>
          <button
            type="button"
            onMouseEnter={onMouseEnter}
            onClick={() => setIsListOpen(!isListOpen)}
            className={buttonClass}
            aria-expanded={isListOpen}
            aria-controls="sidebar-boards"
          >
            {buttonContent}
          </button>
          {isListOpen && (
            <div id="sidebar-boards" className="mt-1 space-y-px">
              {!!boards?.length && (
                <ul className="max-h-[min(50dvh,24rem)] space-y-px overflow-y-auto">
                  {boards.map((board) => (
                    <li key={board.publicId}>
                      <Link
                        href={`/boards/${board.publicId}`}
                        {...loadsBackground(board.background)}
                        onClick={closeSideNav}
                        className={twMerge(
                          listItemClass,
                          board.publicId === currentBoardId && currentItemClass,
                        )}
                        aria-current={
                          board.publicId === currentBoardId ? "page" : undefined
                        }
                      >
                        <span className="truncate">{board.name}</span>
                        {board.favorite && (
                          <HiStar
                            className={twMerge(menuIconClass, "ml-auto")}
                            aria-hidden="true"
                          />
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                href="/boards"
                onClick={closeSideNav}
                className={twMerge(
                  listItemClass,
                  "group",
                  router.pathname === "/boards" && currentItemClass,
                )}
                aria-current={
                  router.pathname === "/boards" ? "page" : undefined
                }
              >
                <HiOutlineSquares2X2 className={menuIconClass} />
                {t`View all boards`}
                <span className="ml-auto hidden md:group-hover:inline-flex">
                  {shortcutKeys}
                </span>
              </Link>
              {canCreateBoard && (
                <button
                  type="button"
                  onClick={newBoard}
                  className={listItemClass}
                >
                  <HiPlus className={menuIconClass} />
                  {t`New board`}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <Menu as="div" className="relative">
          <Menu.Button
            onMouseEnter={onMouseEnter}
            className={buttonClass}
            aria-label={t`Boards`}
            title={t`Boards`}
          >
            {buttonContent}
          </Menu.Button>

          <Transition
            as={Fragment}
            enter="transition ease-out duration-100"
            enterFrom="transform opacity-0 scale-95"
            enterTo="transform opacity-100 scale-100"
            leave="transition ease-in duration-75"
            leaveFrom="transform opacity-100 scale-100"
            leaveTo="transform opacity-0 scale-95"
          >
            <Menu.Items
              className={twMerge(
                menuContentClass,
                "absolute left-0 mt-1 origin-top-left",
              )}
            >
              {!!boards?.length && (
                <>
                  <div className="max-h-[min(50vh,24rem)] overflow-y-auto">
                    {boards.map((board) => (
                      <Menu.Item key={board.publicId}>
                        <Link
                          href={`/boards/${board.publicId}`}
                          {...loadsBackground(board.background)}
                          onClick={closeSideNav}
                          className={menuItemClass}
                          aria-current={
                            board.publicId === currentBoardId
                              ? "page"
                              : undefined
                          }
                        >
                          <span className="truncate">{board.name}</span>
                          <span className="ml-auto flex shrink-0 items-center gap-1.5">
                            {board.favorite && (
                              <HiStar
                                className={menuIconClass}
                                aria-hidden="true"
                              />
                            )}
                            {board.publicId === currentBoardId && (
                              <HiCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        </Link>
                      </Menu.Item>
                    ))}
                  </div>
                  <div className={menuSeparatorClass} />
                </>
              )}
              <Menu.Item>
                <Link
                  href="/boards"
                  onClick={closeSideNav}
                  className={menuItemClass}
                >
                  <HiOutlineSquares2X2 className={menuIconClass} />
                  {t`View all boards`}
                  <span className="ml-auto hidden md:inline-flex">
                    {shortcutKeys}
                  </span>
                </Link>
              </Menu.Item>
              {canCreateBoard && (
                <Menu.Item>
                  <button
                    type="button"
                    onClick={newBoard}
                    className={menuItemClass}
                  >
                    <HiPlus className={menuIconClass} />
                    {t`New board`}
                  </button>
                </Menu.Item>
              )}
            </Menu.Items>
          </Transition>
        </Menu>
      )}

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === NEW_BOARD_MODAL}
      >
        <NewBoardForm />
      </Modal>
    </>
  );
}
