import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import {
  HiOutlineClock,
  HiOutlineSquare3Stack3D,
  HiOutlineTag,
  HiOutlineUserCircle,
} from "react-icons/hi2";
import { IoFilterOutline } from "react-icons/io5";
import { TbRobot } from "react-icons/tb";

import type { BoardDetailDtoOutputWorkspaceMembersItemStatus } from "@kan/api-client/hooks";

import type { BoardAgent } from "~/utils/agents";
import AgentAvatar, { agentLabel } from "~/components/AgentAvatar";
import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import LabelIcon from "~/components/LabelIcon";
import {
  formatMemberDisplayName,
  formatToArray,
  getAvatarUrl,
} from "~/utils/helpers";
import { HIDE_DONE, isHidingDone } from "../hideDone";
import { getBoardFilterMembers } from "../memberFilters";

interface Member {
  publicId: string;
  status: BoardDetailDtoOutputWorkspaceMembersItemStatus;
  user: {
    name: string | null;
    image: string | null;
    email?: string;
  } | null;
}

interface Label {
  publicId: string;
  name: string;
  colourCode: string | null;
}

interface List {
  publicId: string;
  name: string;
}

/** On the corner of the button, when anything is filtered. */
export const FilterCount = ({ count }: { count: number }) =>
  count > 0 && (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-light-100 bg-light-1000 text-[8px] leading-none font-bold text-light-600 dark:border-dark-50 dark:bg-dark-1000 dark:text-dark-600"
    >
      {count}
    </span>
  );

const Filters = ({
  position = "right",
  labels,
  members,
  agents = [],
  assignedMemberPublicIds,
  lists,
  canHideDone = false,
  isLoading,
}: {
  position?: "left" | "right";
  labels: Label[];
  members: Member[];
  agents?: BoardAgent[];
  assignedMemberPublicIds?: ReadonlySet<string>;
  lists: List[];
  canHideDone?: boolean;
  isLoading: boolean;
}) => {
  const router = useRouter();
  const { i18n } = useLingui();

  const clearFilters = async () => {
    try {
      await router.push({
        pathname: router.pathname,
        query: {
          ...router.query,
          members: [],
          agents: [],
          labels: [],
          lists: [],
          dueDate: [],
          done: [],
        },
      });
    } catch (error) {
      console.error(error);
    }
  };

  const formattedMembers = getBoardFilterMembers(
    members,
    assignedMemberPublicIds,
    i18n.locale,
  ).map((member) => ({
    key: member.publicId,
    value: `${formatMemberDisplayName(
      member.user?.name ?? null,
      member.user?.email ?? null,
    )}${member.status === "paused" ? ` (${t`Paused`})` : ""}`,
    selected: !!router.query.members?.includes(member.publicId),
    leftIcon: (
      <Avatar
        size="2xs"
        name={member.user?.name ?? ""}
        imageUrl={
          member.user?.image ? getAvatarUrl(member.user.image) : undefined
        }
        email={member.user?.email ?? ""}
        paused={member.status === "paused"}
      />
    ),
  }));

  const formattedAgents = agents
    .map((agent) => ({
      key: agent.publicId,
      value: agentLabel(agent),
      selected: !!router.query.agents?.includes(agent.publicId),
      isAssigned: agent.isAssigned,
      leftIcon: <AgentAvatar size="2xs" agent={agent} />,
    }))
    .filter(({ isAssigned, selected }) => isAssigned || selected);

  const formattedLabels = labels.map((label) => ({
    key: label.publicId,
    value: label.name,
    selected: !!router.query.labels?.includes(label.publicId),
    leftIcon: <LabelIcon colourCode={label.colourCode} />,
  }));

  const formattedLists = lists.map((list) => ({
    key: list.publicId,
    value: list.name,
    selected: !!router.query.lists?.includes(list.publicId),
  }));

  const dueDateItems = [
    {
      key: "overdue",
      value: t`Overdue`,
      selected: !!router.query.dueDate?.includes("overdue"),
    },
    {
      key: "today",
      value: t`Due today`,
      selected: !!router.query.dueDate?.includes("today"),
    },
    {
      key: "tomorrow",
      value: t`Due tomorrow`,
      selected: !!router.query.dueDate?.includes("tomorrow"),
    },
    {
      key: "next-week",
      value: t`Due next week`,
      selected: !!router.query.dueDate?.includes("next-week"),
    },
    {
      key: "next-month",
      value: t`Due next month`,
      selected: !!router.query.dueDate?.includes("next-month"),
    },
    {
      key: "no-due-date",
      value: t`No dates`,
      selected: !!router.query.dueDate?.includes("no-due-date"),
    },
  ];

  const hidesDone = isHidingDone(router.query);

  const filterCounts = {
    members: formatToArray(router.query.members).length,
    agents: formatToArray(router.query.agents).length,
    labels: formatToArray(router.query.labels).length,
    lists: formatToArray(router.query.lists).length,
    dueDate: formatToArray(router.query.dueDate).length,
    done: canHideDone && hidesDone ? 1 : 0,
  };

  const groups = [
    ...(formattedMembers.length
      ? [
          {
            key: "members",
            label: t`Members`,
            icon: <HiOutlineUserCircle size={16} />,
            items: formattedMembers,
            selectedCount: filterCounts.members,
          },
        ]
      : []),
    ...(formattedAgents.length
      ? [
          {
            key: "agents",
            label: t`Agents`,
            icon: <TbRobot size={16} />,
            items: formattedAgents,
            selectedCount: filterCounts.agents,
          },
        ]
      : []),
    {
      key: "labels",
      label: t`Labels`,
      icon: <HiOutlineTag size={16} />,
      items: formattedLabels,
      selectedCount: filterCounts.labels,
    },
    ...(formattedLists.length
      ? [
          {
            key: "lists",
            label: t`Lists`,
            icon: <HiOutlineSquare3Stack3D size={16} />,
            items: formattedLists,
            selectedCount: filterCounts.lists,
          },
        ]
      : []),
    {
      key: "dueDate",
      label: t`Due date`,
      icon: <HiOutlineClock size={16} />,
      items: dueDateItems,
      selectedCount: filterCounts.dueDate,
    },
  ];

  const handleSelect = async (
    groupKey: string | null,
    item: { key: string },
  ) => {
    if (groupKey === null) {
      await router.push({
        pathname: router.pathname,
        query: { ...router.query, done: hidesDone ? [] : HIDE_DONE },
      });
      return;
    }
    const currentQuery = router.query[groupKey] ?? [];
    const formattedCurrentQuery = Array.isArray(currentQuery)
      ? currentQuery
      : [currentQuery];

    const updatedQuery = formattedCurrentQuery.includes(item.key)
      ? formattedCurrentQuery.filter((key) => key !== item.key)
      : [...formattedCurrentQuery, item.key];

    try {
      await router.push({
        pathname: router.pathname,
        query: { ...router.query, [groupKey]: updatedQuery },
      });
    } catch (error) {
      console.error(error);
    }
  };

  const numOfFilters = Object.values(filterCounts).reduce(
    (total, count) => total + count,
    0,
  );

  return (
    <div className="relative">
      <CheckboxDropdown
        items={
          canHideDone
            ? [{ key: HIDE_DONE, value: t`Hide done`, selected: hidesDone }]
            : undefined
        }
        groups={groups}
        handleSelect={handleSelect}
        position={position}
        onClear={numOfFilters > 0 ? clearFilters : undefined}
      >
        <Button variant="quiet" size="sm" disabled={isLoading}>
          <span className="flex items-center gap-2">
            <IoFilterOutline />
            <span className="hidden sm:inline @max-[800px]/board-header:sr-only">{t`Filter`}</span>
          </span>
        </Button>
        <FilterCount count={numOfFilters} />
      </CheckboxDropdown>
    </div>
  );
};

export default Filters;
