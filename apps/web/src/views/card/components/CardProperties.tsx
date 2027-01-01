import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";

import type { CardFields } from "../useCardFields";
import type { getCardAgentOptions } from "./agentOptions";
import type { getCardMemberOptions } from "./memberOptions";
import type { CardDetail } from "~/utils/cardCache";
import LabelIcon from "~/components/LabelIcon";
import { useModal } from "~/providers/modal";
import {
  AssigneeField,
  DueDateField,
  LabelField,
  ListField,
  PropertyRow,
} from "./fields";

export default function CardProperties({
  card,
  fields,
  members,
  agents,
  canEdit,
  isTemplate,
  onCreateLabel,
}: {
  card: CardDetail;
  fields: CardFields;
  members: ReturnType<typeof getCardMemberOptions>;
  agents: ReturnType<typeof getCardAgentOptions>;
  canEdit: boolean;
  isTemplate?: boolean;
  onCreateLabel: () => void;
}) {
  const router = useRouter();
  const { openModal } = useModal();
  const labelIds = new Set(card.labels.map(({ publicId }) => publicId));

  const toggleAssignee = (key: string, on: boolean) => {
    const agent = agents.find((option) => option.key === key)?.agent;
    if (agent) return fields.setAgent.mutate({ agent, on });

    const member = members.find((option) => option.key === key);
    if (!member) return;
    fields.setMember.mutate({
      member: {
        publicId: key,
        email: member.email ?? "",
        status: member.status,
        user: { id: member.userId, name: member.name },
      },
      on,
    });
  };

  return (
    <div className="flex flex-col gap-0.5">
      <PropertyRow label={t`List`}>
        <ListField
          lists={card.list.board.lists.map((list) => ({
            key: list.publicId,
            value: list.name,
            selected: list.publicId === card.list.publicId,
          }))}
          onSelect={(listPublicId) =>
            fields.update.mutate({ listPublicId, index: 0 })
          }
          disabled={!canEdit || !!card.archivedAt}
        />
      </PropertyRow>
      {!isTemplate && (
        <PropertyRow label={t`Assignees`}>
          <AssigneeField
            options={[...members, ...agents]}
            onToggle={toggleAssignee}
            onInvite={() =>
              void router
                .push("/members")
                .then(() => openModal("INVITE_MEMBER"))
            }
            disabled={!canEdit}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t`Due date`}>
        <DueDateField
          dueDate={card.dueDate ? new Date(card.dueDate) : null}
          isDone={card.list.showDone && !!card.completedAt}
          onChange={(dueDate) => fields.update.mutate({ dueDate })}
          disabled={!canEdit}
        />
      </PropertyRow>
      <PropertyRow label={t`Labels`}>
        <LabelField
          options={card.list.board.labels.map((label) => ({
            key: label.publicId,
            value: label.name,
            selected: labelIds.has(label.publicId),
            leftIcon: <LabelIcon colourCode={label.colourCode} />,
          }))}
          onToggle={(publicId, on) => fields.setLabel.mutate({ publicId, on })}
          onCreate={onCreateLabel}
          onEdit={(labelPublicId) => openModal("EDIT_LABEL", labelPublicId)}
          disabled={!canEdit}
        />
      </PropertyRow>
    </div>
  );
}
