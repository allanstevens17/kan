import type { ReactNode } from "react";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { twMerge } from "tailwind-merge";

import { authClient } from "@kan/auth/client";

import type { ResolvedBoard } from "../resolveBoard";
import AgentAvatar, { agentLabel } from "~/components/AgentAvatar";
import Avatar from "~/components/Avatar";
import { Tooltip } from "~/components/Tooltip";
import {
  formatMemberDisplayName,
  formatToArray,
  getAvatarUrl,
} from "~/utils/helpers";
import { getBoardFaces } from "../boardFaces";

/** Fork addition: click someone, or an agent, to see only their cards. */
export default function BoardFaces({ board }: { board: ResolvedBoard }) {
  const router = useRouter();
  const { i18n } = useLingui();
  const { data: session } = authClient.useSession();

  const pickedMembers = formatToArray(router.query.members);
  const pickedAgents = formatToArray(router.query.agents);
  const picked = [...pickedMembers, ...pickedAgents];

  const { people, agents } = getBoardFaces({
    members: board.workspace.members,
    agents: board.agents,
    userId: session?.user.id,
    assignedMemberPublicIds: board.assignedMemberPublicIds,
    pickedMembers,
    pickedAgents,
    locale: i18n.locale,
  });

  // On your own there is nobody to tell apart.
  if (people.length + agents.length < 2) return null;

  const face = (
    group: "members" | "agents",
    publicId: string,
    label: string,
    avatar: ReactNode,
  ) => {
    const isPicked = picked.includes(publicId);
    const isOnlyOne = isPicked && picked.length === 1;
    return (
      <Tooltip
        key={publicId}
        content={isOnlyOne ? t`Show everyone's cards` : label}
      >
        <button
          type="button"
          aria-label={t`Only cards of ${label}`}
          aria-pressed={isPicked}
          onClick={() => {
            const query = { ...router.query };
            delete query.members;
            delete query.agents;
            if (!isOnlyOne) query[group] = publicId;
            void router.push({ pathname: router.pathname, query });
          }}
          className={twMerge(
            "flex rounded-full p-[2px] ring-2 ring-transparent transition focus-visible:ring-light-900 focus-visible:outline-hidden dark:focus-visible:ring-dark-900",
            isPicked && "ring-light-1000 dark:ring-dark-1000",
            picked.length > 0 && !isPicked && "opacity-50 hover:opacity-100",
          )}
        >
          {/* Its own title would show as a second tooltip. */}
          <span className="pointer-events-none flex [&>*]:h-7! [&>*]:w-7!">
            {avatar}
          </span>
        </button>
      </Tooltip>
    );
  };

  return (
    <div
      role="group"
      aria-label={t`Cards by person`}
      className="hidden items-center gap-0.5 md:flex @max-[600px]/board-header:hidden"
    >
      {people.map(({ publicId, user, status, isMe }) => {
        const name = formatMemberDisplayName(
          user?.name ?? null,
          user?.email ?? null,
        );
        return face(
          "members",
          publicId,
          isMe ? t`${name} (you)` : name,
          <Avatar
            size="sm"
            name={user?.name ?? ""}
            email={user?.email ?? ""}
            imageUrl={user?.image ? getAvatarUrl(user.image) : undefined}
            paused={status === "paused"}
          />,
        );
      })}
      {people.length > 0 && agents.length > 0 && (
        <span
          aria-hidden
          className="mx-1 h-4 w-px bg-light-600 dark:bg-dark-600"
        />
      )}
      {agents.map((agent) =>
        face(
          "agents",
          agent.publicId,
          agentLabel(agent),
          <AgentAvatar agent={agent} />,
        ),
      )}
    </div>
  );
}
