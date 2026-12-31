import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  getGetMyAgentInstructionsQueryKey,
  getGetWorkspaceAgentGuideQueryKey,
  useGetAgentOrientation,
  useGetMyAgentInstructions,
  useGetWorkspaceAgentGuide,
  useSaveMyAgentInstructions,
  useSaveWorkspaceAgentGuide,
} from "@kan/api-client/hooks";

import Button from "~/components/Button";
import FeedbackModal from "~/components/FeedbackModal";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import AgentGuideEditor from "./components/AgentGuideEditor";
import AgentList from "./components/AgentList";
import { SettingsRow } from "./components/SettingsRow";

const textBoxClass =
  "rounded-md bg-light-100 px-3 py-2 font-mono text-xs text-neutral-900 dark:bg-dark-100 dark:text-dark-1000";

/** The exact text an agent gets, so nobody has to guess what it was told. */
function OrientationPreview({
  workspacePublicId,
}: {
  workspacePublicId: string;
}) {
  const { data, isError } = useGetAgentOrientation(
    { workspace: workspacePublicId },
    { query: { select: (res) => res.data.text, staleTime: 0 } },
  );

  return (
    <pre
      className={`max-h-[480px] overflow-y-auto leading-5 whitespace-pre-wrap ${textBoxClass}`}
    >
      {isError ? t`Could not load this. Please try again.` : (data ?? "…")}
    </pre>
  );
}

/** Fork addition: what agents are told, and how to connect one. */
export default function AgentSettings() {
  const { modalContentType, isOpen } = useModal();
  const { workspace } = useWorkspace();
  const { showPopup } = usePopup();
  const queryClient = useQueryClient();
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const workspacePublicId = workspace.publicId;
  const hasWorkspace = workspacePublicId.length >= 12;

  const { data: instructions } = useGetMyAgentInstructions({
    query: { select: (res) => res.data },
  });
  const { data: guide } = useGetWorkspaceAgentGuide(workspacePublicId, {
    query: { enabled: hasWorkspace, select: (res) => res.data },
  });

  const onError = () =>
    showPopup({
      header: t`Could not save`,
      message: t`Your text is still here. Please try again.`,
      icon: "error",
    });
  const refreshPreview = () =>
    queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        String(queryKey[0]).endsWith("/agents/orientation"),
    });

  const saveInstructions = useSaveMyAgentInstructions({
    mutation: {
      onSuccess: (res) => {
        queryClient.setQueryData(getGetMyAgentInstructionsQueryKey(), res);
        void refreshPreview();
      },
      onError,
    },
  });
  const saveGuide = useSaveWorkspaceAgentGuide({
    mutation: {
      onSuccess: (res, variables) => {
        queryClient.setQueryData(
          getGetWorkspaceAgentGuideQueryKey(variables.workspacePublicId),
          res,
        );
        void refreshPreview();
      },
      onError,
    },
  });

  return (
    <>
      <PageHead title={t`Settings | Agents`} />

      <div className="mb-8 divide-y divide-light-300 dark:divide-dark-200">
        <div className="py-3">
          <AgentList />
        </div>

        <div className="py-3">
          <SettingsRow
            stacked
            title={t`Your instructions`}
            description={t`Every agent working for you reads these first, in every workspace. Only you can see them.`}
          >
            <AgentGuideEditor
              label={t`Your instructions`}
              placeholder={t`For example: ask me before you move a card to Done.`}
              guide={instructions}
              isSaving={saveInstructions.isPending}
              onSave={(content) =>
                saveInstructions.mutateAsync({ data: { content } })
              }
            />
          </SettingsRow>
        </div>

        {hasWorkspace && (
          <div className="py-3">
            <SettingsRow
              stacked
              title={t`Guide to ${workspace.name}`}
              description={t`What the boards and lists here mean. Agents read it before they change anything. Everyone in this workspace can read it, so keep private things out.`}
            >
              <AgentGuideEditor
                key={workspacePublicId}
                label={t`Guide to ${workspace.name}`}
                placeholder={t`For example: new requests go in Inbox. Waiting means someone outside owes us an answer.`}
                guide={guide}
                isSaving={saveGuide.isPending}
                onSave={(content) =>
                  saveGuide.mutateAsync({
                    workspacePublicId,
                    data: { content },
                  })
                }
              />
            </SettingsRow>
            <SettingsRow
              title={t`What an agent reads`}
              description={t`The general rules, your instructions and this guide, exactly as an agent gets them.`}
            >
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={isPreviewOpen}
                onClick={() => setIsPreviewOpen((open) => !open)}
              >
                {isPreviewOpen ? t`Hide` : t`Show`}
              </Button>
            </SettingsRow>
            {isPreviewOpen && (
              <OrientationPreview workspacePublicId={workspacePublicId} />
            )}
          </div>
        )}
      </div>

      {/* Global modals */}
      <Modal
        modalSize="md"
        isVisible={isOpen && modalContentType === "NEW_FEEDBACK"}
      >
        <FeedbackModal />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
      >
        <NewWorkspaceForm />
      </Modal>
    </>
  );
}
