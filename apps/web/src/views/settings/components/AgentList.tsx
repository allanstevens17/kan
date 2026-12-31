import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { HiEllipsisHorizontal } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import {
  getGetAgentsQueryKey,
  useConnectAgentTool,
  useCreateAgent,
  useDeleteAgent,
  useDisconnectAgentTool,
  useGetAgents,
  usePauseAgent,
  useRemoveAgentPhoto,
  useRenewAgentSetup,
  useUpdateAgent,
} from "@kan/api-client/hooks";

import type { AgentSetup } from "./AgentSetupMessage";
import type { Agent, AgentTool } from "~/utils/agents";
import AgentAvatar from "~/components/AgentAvatar";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import Modal from "~/components/modal";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import {
  agentName,
  agentToolName,
  describeLimits,
  describeReach,
} from "~/utils/agents";
import AgentForm, { DialogTitle, ToolPicker } from "./AgentForm";
import AgentSetupMessage from "./AgentSetupMessage";
import Avatar from "./Avatar";

const FORM = "AGENT_FORM";
const SETUP = "AGENT_SETUP";
const CONNECT = "AGENT_CONNECT";
const REMOVE = "AGENT_REMOVE";
const DISCONNECT = "AGENT_DISCONNECT";
const TARGET = "AGENT_TARGET";

/** What the open dialog is about. */
interface Target {
  publicId: string;
  label: string;
  agent?: Agent;
}

const textClass = "text-xs text-pretty text-light-900 dark:text-dark-900";

function Confirm({
  title,
  text,
  action,
  isPending,
  onConfirm,
}: {
  title: string;
  text: string;
  action: string;
  isPending: boolean;
  onConfirm: () => void;
}) {
  const { closeModal } = useModal();
  return (
    <div className="p-5">
      <h2 className="pb-2 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {title}
      </h2>
      <p className="text-sm text-light-900 dark:text-dark-900">{text}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={closeModal}>
          {t`Cancel`}
        </Button>
        <Button size="sm" isLoading={isPending} onClick={onConfirm}>
          {action}
        </Button>
      </div>
    </div>
  );
}

function ConnectTool({
  isPending,
  onConnect,
}: {
  isPending: boolean;
  onConnect: (tool: AgentTool) => void;
}) {
  const [tool, setTool] = useState<AgentTool>("claude-code");
  return (
    <div className="p-5">
      <DialogTitle>{t`Connect another tool`}</DialogTitle>
      <p className={twMerge("mb-3", textClass)}>
        {t`It gets the same access and limits, and a key of its own.`}
      </p>
      <ToolPicker value={tool} onChange={setTool} />
      <div className="mt-5 flex justify-end">
        <Button size="sm" isLoading={isPending} onClick={() => onConnect(tool)}>
          {t`Connect`}
        </Button>
      </div>
    </div>
  );
}

/** Fork addition: someone's own agents, and the tools connected to them. */
export default function AgentList() {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const { availableWorkspaces } = useWorkspace();
  const { dateLocale } = useLocalisation();
  const {
    isOpen,
    modalContentType,
    openModal,
    closeModal,
    getModalState,
    setModalState,
  } = useModal();

  const {
    data: agents,
    isError,
    isLoading,
  } = useGetAgents({
    // So that a tool shows up as connected while the page is open.
    query: { select: (res) => res.data, refetchInterval: 15_000 },
  });

  const done = {
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getGetAgentsQueryKey() });
      closeModal();
    },
    onError: (error: unknown) =>
      showPopup({
        header: t`Could not save`,
        message:
          (error instanceof Error && error.message) || t`Please try again.`,
        icon: "error",
      }),
  };
  const thenSetup = {
    ...done,
    onSuccess: ({ data }: { data: AgentSetup }) => {
      done.onSuccess();
      setModalState(SETUP, data);
      // Not by a click outside: the message can't be shown again.
      openModal(SETUP, undefined, undefined, false);
    },
  };
  const create = useCreateAgent({ mutation: thenSetup });
  const connect = useConnectAgentTool({ mutation: thenSetup });
  const renew = useRenewAgentSetup({ mutation: thenSetup });
  const update = useUpdateAgent({ mutation: done });
  const pause = usePauseAgent({ mutation: done });
  const remove = useDeleteAgent({ mutation: done });
  const removePhoto = useRemoveAgentPhoto({ mutation: done });
  const disconnect = useDisconnectAgentTool({ mutation: done });

  const workspaceName = (publicId: string) =>
    availableWorkspaces.find((w) => w.publicId === publicId)?.name;
  const isShown = (type: string) => isOpen && modalContentType === type;
  // Kept apart from the open dialog, which forgets it while still fading out.
  const target = getModalState(TARGET) as Target | undefined;
  const targetId = target?.publicId ?? "";
  const label = target?.label ?? "";
  const open = (type: string, about?: Target) => {
    setModalState(TARGET, about);
    openModal(type);
  };
  const aboutAgent = (agent: Agent): Target => ({
    publicId: agent.publicId,
    label: agentName(agent),
    agent,
  });

  const status = ({ connected, lastActive }: Agent["connections"][number]) => {
    if (!connected) return t`Waiting to be set up`;
    if (!lastActive) return t`Set up, not used yet`;
    const ago = formatDistanceToNow(new Date(lastActive), {
      addSuffix: true,
      locale: dateLocale,
    });
    return t`Last active ${ago}`;
  };

  return (
    <>
      <div className="flex items-center justify-between gap-8 pt-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-neutral-900 dark:text-dark-1000">
            {t`Your agents`}
          </h2>
          <p className={twMerge("mt-1 max-w-[440px]", textClass)}>
            {t`Each one works your boards for you, with its own access and limits. Others see its name and photo once it has a card on their board, or if you let them assign it one.`}
          </p>
        </div>
        <Button size="sm" onClick={() => open(FORM)}>
          {t`New agent`}
        </Button>
      </div>

      <div className="py-3">
        {!agents?.length ? (
          <p className={twMerge("py-2", textClass)}>
            {isError
              ? t`Could not load this. Please try again.`
              : isLoading
                ? "…"
                : t`No agents yet. Add one for Claude Code, Codex or anything else that can run a command.`}
          </p>
        ) : (
          <ul className="space-y-3">
            {agents.map((agent) => (
              <li
                key={agent.publicId}
                className="rounded-lg px-4 py-3 ring-1 ring-light-400 ring-inset dark:ring-dark-300"
              >
                <div className="flex items-start justify-between gap-4">
                  <Avatar
                    userId={agent.publicId}
                    userImage={agent.image}
                    uploadPath={`/agents/${agent.publicId}/photo`}
                    queryKey={getGetAgentsQueryKey()}
                    size={36}
                    placeholder={
                      <AgentAvatar
                        size="md"
                        agent={{
                          name: agentName(agent),
                          tools: [],
                          isOwn: true,
                          ownerName: null,
                          image: null,
                          status: "active",
                        }}
                      />
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-medium text-neutral-900 dark:text-dark-1000">
                      {agentName(agent)}
                      {agent.paused && (
                        <span className="ml-2 rounded-full bg-light-300 px-2 py-0.5 text-[11px] font-medium text-light-1000 dark:bg-dark-300 dark:text-dark-1000">
                          {t`Paused`}
                        </span>
                      )}
                    </h3>
                    <p className={textClass}>
                      {describeReach(agent, workspaceName)}
                    </p>
                    <p className={textClass}>{describeLimits(agent)}</p>
                    {agent.othersCanAssign && (
                      <p className={textClass}>
                        {t`Others on its boards can assign it cards`}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => open(FORM, aboutAgent(agent))}
                    >
                      {t`Edit`}
                    </Button>
                    <Dropdown
                      ariaLabel={t`Agent options`}
                      items={[
                        {
                          label: t`Connect another tool`,
                          action: () => open(CONNECT, aboutAgent(agent)),
                        },
                        {
                          label: agent.paused ? t`Resume` : t`Pause`,
                          action: () =>
                            pause.mutate({
                              agentPublicId: agent.publicId,
                              data: { paused: !agent.paused },
                            }),
                        },
                        ...(agent.image
                          ? [
                              {
                                label: t`Remove photo`,
                                action: () =>
                                  removePhoto.mutate({
                                    agentPublicId: agent.publicId,
                                  }),
                              },
                            ]
                          : []),
                        {
                          label: t`Remove agent`,
                          action: () => open(REMOVE, aboutAgent(agent)),
                        },
                      ]}
                    >
                      <HiEllipsisHorizontal className="h-5 w-5 text-light-900 dark:text-dark-900" />
                    </Dropdown>
                  </div>
                </div>

                {agent.connections.length > 0 && (
                  <ul className="mt-3 divide-y divide-light-300 border-t border-light-300 dark:divide-dark-300 dark:border-dark-300">
                    {agent.connections.map((connection) => (
                      <li
                        key={connection.publicId}
                        className="flex items-center justify-between gap-4 pt-1.5 pb-1 text-xs last:pb-0"
                      >
                        <span className="whitespace-nowrap text-neutral-900 dark:text-dark-1000">
                          {agentToolName(connection.tool)}
                        </span>
                        <span className="ml-auto text-right text-light-900 dark:text-dark-900">
                          {status(connection)}
                        </span>
                        <Dropdown
                          ariaLabel={t`Tool options`}
                          items={[
                            {
                              label: t`New setup message`,
                              action: () =>
                                renew.mutate({
                                  connectionPublicId: connection.publicId,
                                }),
                            },
                            {
                              label: t`Disconnect`,
                              action: () =>
                                open(DISCONNECT, {
                                  publicId: connection.publicId,
                                  label: agentToolName(connection.tool),
                                }),
                            },
                          ]}
                        >
                          <HiEllipsisHorizontal className="h-4 w-4 text-light-900 dark:text-dark-900" />
                        </Dropdown>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal modalSize="md" positionFromTop="sm" isVisible={isShown(FORM)}>
        <AgentForm
          key={targetId}
          agent={target?.agent}
          isSaving={create.isPending || update.isPending}
          onSave={(settings, tool) =>
            target?.agent
              ? update.mutate({
                  agentPublicId: targetId,
                  data: settings,
                })
              : create.mutate({ data: { ...settings, tool } })
          }
        />
      </Modal>
      <Modal modalSize="md" isVisible={isShown(SETUP)}>
        <AgentSetupMessage
          setup={getModalState(SETUP) as AgentSetup | undefined}
        />
      </Modal>
      <Modal modalSize="md" isVisible={isShown(CONNECT)}>
        <ConnectTool
          isPending={connect.isPending}
          onConnect={(tool) =>
            connect.mutate({ agentPublicId: targetId, data: { tool } })
          }
        />
      </Modal>
      <Modal modalSize="sm" isVisible={isShown(REMOVE)}>
        <Confirm
          title={t`Remove ${label}?`}
          text={t`Its keys stop working right away, on every tool. What it did on your boards stays, and it stays on its cards, greyed out, until someone takes it off.`}
          action={t`Remove agent`}
          isPending={remove.isPending}
          onConfirm={() => remove.mutate({ agentPublicId: targetId })}
        />
      </Modal>
      <Modal modalSize="sm" isVisible={isShown(DISCONNECT)}>
        <Confirm
          title={t`Disconnect ${label}?`}
          text={t`Its key stops working right away. The agent's other tools keep theirs.`}
          action={t`Disconnect`}
          isPending={disconnect.isPending}
          onConfirm={() => disconnect.mutate({ connectionPublicId: targetId })}
        />
      </Modal>
    </>
  );
}
