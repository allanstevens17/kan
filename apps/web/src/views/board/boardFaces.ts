import type { BoardDetailDtoOutputWorkspaceMembersItemStatus } from "@kan/api-client/hooks";

import type { BoardAgent } from "../../utils/agents";
import { formatMemberDisplayName } from "../../utils/helpers";

interface FaceMember {
  publicId: string;
  status: BoardDetailDtoOutputWorkspaceMembersItemStatus;
  user: { id: string | null; name: string | null; email?: string } | null;
}

const MAX_PEOPLE = 4;
const MAX_AGENTS = 3;

// The rest are in the filter menu, so only the first few, and any picked there.
const firstFew = <T extends { publicId: string }>(
  sorted: T[],
  picked: string[],
  max: number,
) =>
  sorted.filter(
    ({ publicId }, index) => index < max || picked.includes(publicId),
  );

/** Whose faces the board header shows: you, those with cards here, the rest. */
export const getBoardFaces = <
  TMember extends FaceMember,
  TAgent extends Pick<BoardAgent, "publicId" | "status" | "isAssigned">,
>({
  members,
  agents,
  userId,
  assignedMemberPublicIds,
  pickedMembers,
  pickedAgents,
  locale,
}: {
  members: TMember[];
  agents: TAgent[];
  userId: string | undefined;
  assignedMemberPublicIds: string[];
  pickedMembers: string[];
  pickedAgents: string[];
  locale: string;
}) => {
  const { compare } = new Intl.Collator(locale, { sensitivity: "base" });
  const name = ({ user }: TMember) =>
    formatMemberDisplayName(user?.name ?? null, user?.email ?? null);

  const people = members
    .map((member) => ({
      ...member,
      isMe: !!userId && member.user?.id === userId,
      isAssigned: assignedMemberPublicIds.includes(member.publicId),
    }))
    .filter(
      ({ user, status, isAssigned, publicId }) =>
        user &&
        (status !== "paused" || isAssigned || pickedMembers.includes(publicId)),
    )
    .sort(
      (a, b) =>
        Number(b.isMe) - Number(a.isMe) ||
        Number(b.isAssigned) - Number(a.isAssigned) ||
        compare(name(a), name(b)),
    );
  const workers = agents
    .filter(
      ({ status, isAssigned, publicId }) =>
        status === "active" || isAssigned || pickedAgents.includes(publicId),
    )
    .sort((a, b) => Number(b.isAssigned) - Number(a.isAssigned));

  return {
    people: firstFew(people, pickedMembers, MAX_PEOPLE),
    agents: firstFew(workers, pickedAgents, MAX_AGENTS),
  };
};
