import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FaGithub } from "react-icons/fa";
import { HiMiniArrowTopRightOnSquare } from "react-icons/hi2";

import type { GitHubSignedInDtoOutput } from "@kan/api-client/hooks";
import {
  getGetGitHubAccountsQueryKey,
  useConnectGitHubAccount,
  useDisconnectGitHubAccount,
  useFinishGitHubSignIn,
  useGetGitHubAccounts,
  useStartGitHubSignIn,
} from "@kan/api-client/hooks";

import Button from "~/components/Button";
import ConfirmDelete from "~/components/ConfirmDelete";
import { gitHubErrorMessage, gitHubMessage } from "~/components/GitHubFile";
import Modal from "~/components/modal";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { SettingsRow } from "./SettingsRow";

const DISCONNECT = "DISCONNECT_GITHUB_ACCOUNT";
const NAMES_SHOWN = 4;

function Account({
  account,
  repositories,
  children,
}: {
  account: string;
  repositories: string[] | null;
  children: React.ReactNode;
}) {
  const names = (repositories ?? []).map(
    (name) => name.split("/").slice(1).join("/") || name,
  );
  const more = names.length - NAMES_SHOWN;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <FaGithub
        className="h-4 w-4 shrink-0 text-light-1000 dark:text-dark-1000"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-neutral-900 dark:text-dark-1000">
          {account}
        </p>
        <p className="text-xs break-words text-light-900 dark:text-dark-900">
          {!repositories
            ? t`GitHub doesn't let us in, or didn't answer.`
            : !names.length
              ? t`No repositories`
              : more > 0
                ? t`${names.slice(0, NAMES_SHOWN).join(", ")} and ${more} more`
                : names.join(", ")}
        </p>
      </div>
      {children}
    </li>
  );
}

const listClass =
  "divide-y divide-light-300 rounded-lg border border-light-300 dark:divide-dark-300 dark:border-dark-300";

/** Fork addition. Which GitHub accounts this workspace shows files from. */
export default function GitHubAccounts() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { workspace, selectWorkspaceById } = useWorkspace();
  const { showPopup } = usePopup();
  const { openModal, modalContentType, entityId, isOpen } = useModal();
  const [signedIn, setSignedIn] = useState<GitHubSignedInDtoOutput | null>(
    null,
  );

  const { data: accounts } = useGetGitHubAccounts(workspace.publicId, {
    query: {
      enabled: !!workspace.publicId,
      select: (res) => res.data,
    },
  });
  const refresh = (workspacePublicId = workspace.publicId) =>
    queryClient.invalidateQueries({
      queryKey: getGetGitHubAccountsQueryKey(workspacePublicId),
    });
  const onError = (error: unknown) =>
    showPopup({
      header: t`Unable to connect GitHub`,
      message: gitHubErrorMessage(error),
      icon: "error",
    });

  const start = useStartGitHubSignIn({
    mutation: {
      onSuccess: ({ data }) => window.location.assign(data.url),
      onError,
    },
  });
  const finish = useFinishGitHubSignIn({
    mutation: {
      onSuccess: ({ data }) => {
        selectWorkspaceById(data.workspacePublicId);
        setSignedIn(data);
        void refresh(data.workspacePublicId);
      },
      onError,
    },
  });
  const connect = useConnectGitHubAccount({
    mutation: {
      onSuccess: (_data, { data: { ticket } }) => {
        setSignedIn(
          (current) =>
            current && {
              ...current,
              results: current.results.map((account) =>
                account.ticket === ticket
                  ? { ...account, isConnected: true }
                  : account,
              ),
            },
        );
        void refresh();
      },
      onError,
    },
  });
  const disconnect = useDisconnectGitHubAccount({
    mutation: {
      onError,
      onSettled: () => {
        setSignedIn(null);
        void refresh();
      },
    },
  });

  // Back from GitHub. What it gave is good for one use.
  const { github: code, state } = router.query;
  const used = useRef<unknown>(null);
  useEffect(() => {
    if (typeof code !== "string" || typeof state !== "string") return;
    if (used.current === code) return;
    used.current = code;
    finish.mutate({ data: { code, state } });
    void router.replace("/settings/integrations", undefined, { shallow: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, state]);

  const connected = accounts?.results ?? [];
  // Of another workspace once someone switches.
  const offered =
    signedIn?.workspacePublicId === workspace.publicId ? signedIn : null;
  const toConnect = offered?.results.filter(({ isConnected }) => !isConnected);
  const toDisconnect = connected.find(({ publicId }) => publicId === entityId);

  return (
    <div className="py-3">
      <SettingsRow
        title={t`GitHub files`}
        description={
          accounts && !accounts.isSetUp
            ? gitHubMessage("not_set_up")
            : t`Show Markdown and text files from GitHub on the boards and cards of ${workspace.name}. They can only be read here.`
        }
      >
        {accounts?.isSetUp && (
          <Button
            size="sm"
            variant="secondary"
            isLoading={start.isPending || finish.isPending}
            onClick={() =>
              start.mutate({ workspacePublicId: workspace.publicId })
            }
          >
            {connected.length ? t`Change` : t`Connect GitHub`}
          </Button>
        )}
      </SettingsRow>

      {connected.length > 0 && (
        <ul className={listClass}>
          {connected.map(({ publicId, account, repositories }) => (
            <Account
              key={publicId}
              account={account}
              repositories={repositories}
            >
              <Button
                size="xs"
                variant="ghost"
                onClick={() => openModal(DISCONNECT, publicId)}
              >
                {t`Disconnect`}
              </Button>
            </Account>
          ))}
        </ul>
      )}

      {offered && (
        <div className="mt-4 rounded-lg bg-light-100 p-4 dark:bg-dark-100">
          <p className="text-sm text-neutral-900 dark:text-dark-1000">
            {toConnect?.length
              ? t`Choose what ${workspace.name} may show files from:`
              : offered.results.length
                ? t`Everything you can open on GitHub is connected.`
                : t`First choose on GitHub which repositories may be read.`}
          </p>
          {!!toConnect?.length && (
            <ul className={`${listClass} mt-3 bg-light-50 dark:bg-dark-50`}>
              {toConnect.map(({ account, repositories, ticket }) => (
                <Account
                  key={account}
                  account={account}
                  repositories={repositories}
                >
                  <Button
                    size="xs"
                    disabled={connect.isPending}
                    onClick={() =>
                      connect.mutate({
                        workspacePublicId: workspace.publicId,
                        data: { ticket },
                      })
                    }
                  >
                    {t`Connect`}
                  </Button>
                </Account>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <Button
              size="sm"
              variant={offered.results.length ? "secondary" : "primary"}
              href={offered.chooseRepositoriesUrl}
              iconRight={<HiMiniArrowTopRightOnSquare />}
            >
              {offered.results.length
                ? t`Add or remove repositories`
                : t`Choose repositories`}
            </Button>
          </div>
        </div>
      )}

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === DISCONNECT}
      >
        {toDisconnect && (
          <ConfirmDelete
            question={t`Disconnect ${toDisconnect.account}?`}
            detail={t`Its files stop showing on boards and cards. Connect it again to bring them back.`}
            confirmLabel={t`Disconnect`}
            onDelete={() =>
              disconnect.mutate({
                workspacePublicId: workspace.publicId,
                connectionPublicId: toDisconnect.publicId,
              })
            }
          />
        )}
      </Modal>
    </div>
  );
}
