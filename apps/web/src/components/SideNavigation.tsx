import Link from "next/link";
import { useRouter } from "next/router";
import { Button } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useTheme } from "next-themes";
import { Fragment, useEffect, useMemo, useState } from "react";
import { HiOutlineBookOpen, HiOutlineInbox } from "react-icons/hi2";
import {
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarLeftExpand,
} from "react-icons/tb";
import { twMerge } from "tailwind-merge";

import type { KeyboardShortcut } from "~/providers/keyboard-shortcuts";
import boardsIconDark from "~/assets/boards-dark.json";
import boardsIconLight from "~/assets/boards-light.json";
import membersIconDark from "~/assets/members-dark.json";
import membersIconLight from "~/assets/members-light.json";
import settingsIconDark from "~/assets/settings-dark.json";
import settingsIconLight from "~/assets/settings-light.json";
import templatesIconDark from "~/assets/templates-dark.json";
import templatesIconLight from "~/assets/templates-light.json";
import BoardMenu from "~/components/BoardMenu";
import ForYouCount from "~/components/ForYouCount";
import ReactiveButton from "~/components/ReactiveButton";
import UserMenu from "~/components/UserMenu";
import WorkspaceMenu from "~/components/WorkspaceMenu";
import {
  useAreas,
  useForYouCounts,
  useRefreshAfterChanges,
} from "~/hooks/useForYou";
import { useWorkspace } from "~/providers/workspace";
import { FOR_YOU_URL } from "~/utils/forYou";
import { PAGES_URL } from "~/utils/pageUrl";

interface SideNavigationProps {
  user: UserType;
  isLoading: boolean;
  onCloseSideNav?: () => void;
  onBackground?: boolean;
}

interface UserType {
  displayName?: string | null | undefined;
  email?: string | null | undefined;
  image?: string | null | undefined;
}

export default function SideNavigation({
  user,
  isLoading,
  onCloseSideNav,
  onBackground = false,
}: SideNavigationProps) {
  const router = useRouter();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isInitialised, setIsInitialised] = useState(false);

  useEffect(() => {
    const savedState = localStorage.getItem("kan_sidebar-collapsed");
    if (savedState !== null) {
      setIsCollapsed(Boolean(JSON.parse(savedState)));
    }
    setIsInitialised(true);
  }, []);

  useEffect(() => {
    if (isInitialised) {
      localStorage.setItem(
        "kan_sidebar-collapsed",
        JSON.stringify(isCollapsed),
      );
    }
  }, [isCollapsed, isInitialised]);

  const { pathname } = router;

  const { resolvedTheme } = useTheme();

  const { i18n } = useLingui();

  // Over a board background the navigation is dark in either theme.
  const isDarkMode = resolvedTheme === "dark" || onBackground;

  const navigation: {
    name: string;
    href: string;
    icon: object;
    keyboardShortcut: KeyboardShortcut;
  }[] = useMemo(
    () => [
      {
        name: t`Boards`,
        href: "/boards",
        icon: isDarkMode ? boardsIconDark : boardsIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "B" }],
          action: () => router.push("/boards"),
          group: "NAVIGATION",
          description: t`Go to boards`,
        },
      },
      {
        name: t`Templates`,
        href: "/templates",
        icon: isDarkMode ? templatesIconDark : templatesIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "T" }],
          action: () => router.push("/templates"),
          group: "NAVIGATION",
          description: t`Go to templates`,
        },
      },
      {
        name: t`Members`,
        href: "/members",
        icon: isDarkMode ? membersIconDark : membersIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "M" }],
          action: () => router.push("/members"),
          group: "NAVIGATION",
          description: t`Go to members`,
        },
      },
      {
        name: t`Settings`,
        href: "/settings",
        icon: isDarkMode ? settingsIconDark : settingsIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "S" }],
          action: () => router.push("/settings"),
          group: "NAVIGATION",
          description: t`Go to settings`,
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDarkMode, i18n.locale],
  );

  // Fork addition: your own area, which is a board of its own kind.
  const { workspace } = useWorkspace();
  const { own, current: openArea } = useAreas();
  const countsIn = useForYouCounts();
  useRefreshAfterChanges();
  const forYouShortcut = useMemo<KeyboardShortcut>(
    () => ({
      type: "SEQUENCE",
      strokes: [{ key: "G" }, { key: "F" }],
      action: () => void router.push(FOR_YOU_URL),
      group: "NAVIGATION",
      description: t`Go to For you`,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i18n.locale],
  );

  const pagesShortcut = useMemo<KeyboardShortcut>(
    () => ({
      type: "SEQUENCE",
      strokes: [{ key: "G" }, { key: "P" }],
      action: () => void router.push(PAGES_URL),
      group: "NAVIGATION",
      description: t`Go to Pages`,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i18n.locale],
  );

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  return (
    <>
      <nav
        className={twMerge(
          "flex h-full w-64 flex-col justify-between border-r border-light-300 bg-light-100 p-3 md:border-r-0 md:py-0 md:pl-0 dark:border-dark-300 dark:bg-dark-100",
          isCollapsed && "md:w-auto",
          onBackground &&
            "bg-black/80 backdrop-blur-md md:bg-transparent md:backdrop-blur-none dark:border-white/10 dark:bg-black/80 md:dark:bg-transparent",
        )}
      >
        <div>
          <div className="hidden h-[45px] items-center justify-between pb-3 md:flex">
            {!isCollapsed && (
              <Link href="/" className="block">
                <h1 className="pl-2 text-[16px] font-bold tracking-tight text-[#cecece]">
                  kan
                </h1>
              </Link>
            )}
            <Button
              onClick={toggleCollapse}
              className={twMerge(
                "flex h-8 items-center justify-center rounded-md hover:bg-light-200 dark:hover:bg-dark-200",
                isCollapsed ? "w-full" : "w-8",
              )}
            >
              {isCollapsed ? (
                <TbLayoutSidebarLeftExpand
                  size={18}
                  className="text-light-900 dark:text-dark-900"
                />
              ) : (
                <TbLayoutSidebarLeftCollapse
                  size={18}
                  className="text-light-900 dark:text-dark-900"
                />
              )}
            </Button>
          </div>
          <div className="mx-1 mb-4 hidden w-auto border-b border-light-300 md:block dark:border-dark-400" />

          <WorkspaceMenu isCollapsed={isCollapsed} />
          <ul role="list" className="space-y-1">
            <li>
              <ReactiveButton
                href={
                  own?.boardPublicId
                    ? `/boards/${own.boardPublicId}`
                    : FOR_YOU_URL
                }
                current={pathname.startsWith(FOR_YOU_URL) || !!openArea}
                name={t`For you`}
                icon={
                  <HiOutlineInbox className="h-[18px] w-[18px]" aria-hidden />
                }
                badge={<ForYouCount counts={countsIn(workspace.publicId)} />}
                isCollapsed={isCollapsed}
                onCloseSideNav={onCloseSideNav}
                keyboardShortcut={forYouShortcut}
              />
            </li>
            {navigation.map((item) => (
              <Fragment key={item.name}>
                <li>
                  {item.href === "/boards" ? (
                    <BoardMenu
                      json={item.icon}
                      isCollapsed={isCollapsed}
                      onCloseSideNav={onCloseSideNav}
                      keyboardShortcut={item.keyboardShortcut}
                    />
                  ) : (
                    <ReactiveButton
                      href={item.href}
                      current={pathname.startsWith(item.href)}
                      name={item.name}
                      json={item.icon}
                      isCollapsed={isCollapsed}
                      onCloseSideNav={onCloseSideNav}
                      keyboardShortcut={item.keyboardShortcut}
                    />
                  )}
                </li>
                {/* Fork addition */}
                {item.href === "/boards" && (
                  <li>
                    <ReactiveButton
                      href={PAGES_URL}
                      current={pathname.startsWith(PAGES_URL)}
                      name={t`Pages`}
                      icon={
                        <HiOutlineBookOpen
                          className="h-[18px] w-[18px]"
                          aria-hidden
                        />
                      }
                      isCollapsed={isCollapsed}
                      onCloseSideNav={onCloseSideNav}
                      keyboardShortcut={pagesShortcut}
                    />
                  </li>
                )}
              </Fragment>
            ))}
          </ul>
        </div>

        <div>
          <UserMenu
            displayName={user.displayName ?? undefined}
            email={user.email ?? "Email not provided?"}
            imageUrl={user.image ?? undefined}
            isLoading={isLoading}
            isCollapsed={isCollapsed}
            onCloseSideNav={onCloseSideNav}
          />
        </div>
      </nav>
    </>
  );
}
