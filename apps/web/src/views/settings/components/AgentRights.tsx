import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiExclamationTriangle } from "react-icons/hi2";

import type { UpdateAgentDto } from "@kan/api-client/hooks";

import Toggle from "~/components/Toggle";
import WarningDialog from "./WarningDialog";

export type AgentRights = Pick<
  UpdateAgentDto,
  "canDelete" | "canManagePeople" | "canManageSettings"
>;

/** Fork addition: the rights that can do lasting damage, each confirmed. */
export default function AgentRightsPicker({
  value,
  onChange,
}: {
  value: AgentRights;
  onChange: (rights: AgentRights) => void;
}) {
  const [asking, setAsking] = useState<keyof AgentRights>();
  // Deleting a workspace takes both rights, so the second one brings it in.
  const deletesWorkspaces = t`With both Delete and Change settings on, it can also delete a whole workspace.`;

  const rights = [
    {
      key: "canDelete" as const,
      title: t`Delete`,
      hint: t`Boards, lists, cards and comments, for good.`,
      question: t`Let this agent delete?`,
      warning: t`It could delete a whole board and every card on it, by mistake or because it misread you. You can't get them back. Without this, it can still archive.`,
      completesPair: value.canManageSettings,
    },
    {
      key: "canManagePeople" as const,
      title: t`Manage people`,
      hint: t`Invite or remove people, change their rights, make a board public or move it to another workspace.`,
      question: t`Let this agent manage people?`,
      warning: t`It could let the wrong person in, lock someone out or show a private board to anyone with the link. What someone has already seen can't be taken back.`,
      completesPair: false,
    },
    {
      key: "canManageSettings" as const,
      title: t`Change settings`,
      hint: t`Workspace settings, webhooks and the guide that agents follow.`,
      question: t`Let this agent change settings?`,
      warning: t`It could send what happens on your boards to an outside address, or rewrite the guide that every agent in the workspace follows.`,
      completesPair: value.canDelete,
    },
  ];
  const asked = rights.find(({ key }) => key === asking);

  return (
    <div className="rounded-lg border border-amber-500/50 bg-amber-50 px-4 pt-3 pb-1 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex gap-2.5">
        <HiExclamationTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div>
          <h4 className="text-sm font-medium text-neutral-900 dark:text-dark-1000">
            {t`Potentially dangerous`}
          </h4>
          <p className="mt-1 text-xs text-pretty text-light-1000 dark:text-dark-950">
            {t`Agents make mistakes, and these can do damage you can't undo. Leave them off unless this agent needs them.`}
          </p>
        </div>
      </div>
      <ul className="mt-2 divide-y divide-amber-500/20">
        {rights.map(({ key, title, hint }) => (
          <li
            key={key}
            className="flex items-center justify-between gap-6 py-2.5"
          >
            <div>
              <p className="text-sm text-neutral-900 dark:text-dark-1000">
                {title}
              </p>
              <p className="text-xs text-pretty text-light-1000 dark:text-dark-950">
                {hint}
              </p>
            </div>
            <Toggle
              label={title}
              showLabel={false}
              isChecked={value[key]}
              onChange={() =>
                value[key]
                  ? onChange({ ...value, [key]: false })
                  : setAsking(key)
              }
            />
          </li>
        ))}
      </ul>
      {value.canDelete && value.canManageSettings && (
        <p className="border-t border-amber-500/20 py-2.5 text-xs font-medium text-pretty text-neutral-900 dark:text-dark-1000">
          {deletesWorkspaces}
        </p>
      )}

      {asked && (
        <WarningDialog
          question={asked.question}
          warning={asked.warning}
          note={asked.completesPair ? deletesWorkspaces : undefined}
          onCancel={() => setAsking(undefined)}
          onAllow={() => {
            onChange({ ...value, [asked.key]: true });
            setAsking(undefined);
          }}
        />
      )}
    </div>
  );
}
