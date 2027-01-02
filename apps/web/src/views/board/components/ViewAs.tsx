import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiChevronDown, HiOutlineEye, HiOutlineUsers } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { BoardDetail } from "~/utils/boardCache";
import Avatar from "~/components/Avatar";
import Dropdown from "~/components/Dropdown";
import { useAreas, useFindArea } from "~/hooks/useForYou";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { getAvatarUrl } from "~/utils/helpers";

type Person = NonNullable<BoardDetail["forYou"]>;

const Face = ({ person }: { person: Pick<Person, "name" | "image"> }) => (
  <Avatar
    size="2xs"
    name={person.name ?? ""}
    email=""
    imageUrl={person.image ? getAvatarUrl(person.image) : undefined}
  />
);

/**
 * Fork addition. Says who else can see an area, and takes workspace admins to
 * someone else's. They stay themselves there, whatever they do.
 */
export default function ViewAs({ person }: { person: Person }) {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const { showPopup } = usePopup();
  const { people } = useAreas();
  const findArea = useFindArea();
  const [isOpening, setIsOpening] = useState(false);

  const open = async (memberPublicId: string) => {
    setIsOpening(true);
    try {
      const area = await findArea(workspace.publicId, memberPublicId);
      await router.push(`/boards/${area}`);
    } catch {
      showPopup({
        header: t`Unable to open this area`,
        message: t`Please try again.`,
        icon: "error",
      });
    } finally {
      setIsOpening(false);
    }
  };

  const isAdmin = workspace.role === "admin";
  // On your own in a workspace there is nobody else to see it.
  const isSeen = person.isYou && (!isAdmin || people.length > 1);
  const seen = t`Admins can see this`;
  const explained = t`Workspace admins can open your area and write on its pages, always under their own name. They can't answer a question for you.`;

  return (
    <>
      {isSeen && (
        <button
          type="button"
          title={explained}
          // On a phone there is nothing to hover over.
          onClick={() =>
            showPopup({ header: seen, message: explained, icon: "info" })
          }
          className="flex h-8 items-center gap-1.5 rounded-[5px] px-1.5 text-xs whitespace-nowrap text-light-900 outline-hidden hover:text-light-1000 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700"
        >
          <HiOutlineEye className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="@max-[950px]/board-header:sr-only">{seen}</span>
        </button>
      )}
      {isAdmin && people.length > 1 && (
        <Dropdown
          ariaLabel={t`View as`}
          disabled={isOpening}
          buttonClassName={twMerge(
            "h-8 w-auto max-w-44 gap-2 px-2.5 text-xs font-semibold text-light-950 dark:text-dark-950",
            !person.isYou &&
              "bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-200 dark:hover:bg-blue-900",
          )}
          items={[...people]
            .sort(
              (a, b) =>
                Number(b.isYou) - Number(a.isYou) ||
                (a.name ?? "").localeCompare(b.name ?? ""),
            )
            .map((one) => {
              const name = one.name ?? t`Someone`;
              return {
                label: one.isYou ? t`${name} (you)` : name,
                icon: <Face person={one} />,
                disabled: one.memberPublicId === person.memberPublicId,
                action: () => void open(one.memberPublicId),
              };
            })}
        >
          {person.isYou ? (
            <HiOutlineUsers
              className="h-4 w-4 shrink-0 @min-[600px]/board-header:hidden"
              aria-hidden="true"
            />
          ) : (
            <Face person={person} />
          )}
          <span className="truncate @max-[600px]/board-header:sr-only">
            {person.isYou ? t`View as` : (person.name ?? t`Someone`)}
          </span>
          <HiChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
        </Dropdown>
      )}
    </>
  );
}
