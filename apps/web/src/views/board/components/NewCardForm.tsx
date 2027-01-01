import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { HiOutlinePaperClip } from "react-icons/hi";
import {
  HiOutlineBarsArrowDown,
  HiOutlineBarsArrowUp,
  HiXMark,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { generateUID } from "@kan/shared/utils";

import type { BoardDetail } from "~/utils/boardCache";
import type { CreateCardInput } from "~/utils/cardMutations";
import Button from "~/components/Button";
import Editor from "~/components/Editor";
import FileDropOverlay from "~/components/FileDropOverlay";
import LabelIcon from "~/components/LabelIcon";
import Toggle from "~/components/Toggle";
import { useFileDrop } from "~/hooks/useFileDrop";
import { useModalFormState } from "~/hooks/useModalFormState";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { getApiFieldError } from "~/utils/apiError";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { createCardFromInput } from "~/utils/cardMutations";
import { uploadFile } from "~/utils/uploadFile";
import { getCardAgentOptions } from "~/views/card/components/agentOptions";
import {
  AssigneeField,
  DueDateField,
  LabelField,
  ListField,
  PropertyRow,
} from "~/views/card/components/fields";
import { getCardMemberOptions } from "~/views/card/components/memberOptions";
import { cardTextClass } from "~/views/card/components/styles";
import { findCardInList } from "../boardUpdates";

type NewCardFormInput = CreateCardInput & {
  isCreateAnotherEnabled: boolean;
  dueDate?: Date | null;
};

interface QueryParams {
  boardPublicId: string;
  members: string[];
  labels: string[];
  lists: string[];
  cardView: "summary";
}

interface NewCardFormProps {
  isTemplate: boolean;
  boardData?: BoardDetail;
  listPublicId: string;
  queryParams: QueryParams;
  initialDueDate?: Date | null;
  onOpenCard: (cardPublicId: string) => void;
}

const toggled = (ids: string[], id: string, on: boolean) =>
  on ? [...ids, id] : ids.filter((other) => other !== id);

export function NewCardForm({
  isTemplate,
  boardData,
  listPublicId,
  queryParams,
  initialDueDate = null,
  onOpenCard,
}: NewCardFormProps) {
  const { showPopup } = usePopup();
  const { closeModal, openModal, modalStates, clearModalState } = useModal();

  const boardCache = useBoardCache();
  const cardCache = useCardCache();

  const { formState, saveFormState } = useModalFormState<NewCardFormInput>({
    modalType: "NEW_CARD",
    initialValues: {
      title: "",
      description: "",
      listPublicId,
      labelPublicIds: [],
      memberPublicIds: [],
      agentPublicIds: [],
      isCreateAnotherEnabled: false,
      position: "start",
      dueDate: initialDueDate,
    },
    resetOnClose: true,
  });

  // Attached once the card is there. Like the rest of the form, they outlast a
  // visit to the label form.
  const {
    formState: { files },
    saveFormState: saveFiles,
  } = useModalFormState<{ files: File[] }>({
    modalType: "NEW_CARD_FILES",
    initialValues: { files: [] },
    resetOnClose: true,
  });
  const addFiles = (added: File[]) => {
    if (added.length) saveFiles({ files: [...files, ...added] });
  };

  const { register, handleSubmit, reset, setValue, watch } =
    useForm<NewCardFormInput>({
      values: formState,
    });

  const labelPublicIds = watch("labelPublicIds");
  const memberPublicIds = watch("memberPublicIds");
  const agentPublicIds = watch("agentPublicIds") ?? [];
  const isCreateAnotherEnabled = watch("isCreateAnotherEnabled");
  const position = watch("position");
  const title = watch("title");
  const description = watch("description");
  const dueDate = watch("dueDate");
  const selectedListPublicId = watch("listPublicId");

  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { isOver, dropProps } = useFileDrop(addFiles, !isTemplate);

  useEffect(() => {
    const subscription = watch((data) => {
      saveFormState(data);
    });
    return () => subscription.unsubscribe();
  }, [watch, saveFormState]);

  useEffect(() => {
    const newLabelId = modalStates.NEW_LABEL_CREATED as string | undefined;
    if (newLabelId !== undefined && !labelPublicIds.includes(newLabelId)) {
      setValue("labelPublicIds", [...labelPublicIds, newLabelId]);
    }
  }, [modalStates, labelPublicIds, setValue]);

  useEffect(() => {
    if (boardData?.labels) {
      const availableLabelIds = boardData.labels.map((label) => label.publicId);
      const newLabelId = modalStates.NEW_LABEL_CREATED as string | undefined;

      if (newLabelId && availableLabelIds.includes(newLabelId)) {
        clearModalState("NEW_LABEL_CREATED");
      }

      const validLabelIds = labelPublicIds.filter(
        (id) => availableLabelIds.includes(id) || id === newLabelId,
      );

      if (validLabelIds.length !== labelPublicIds.length) {
        setValue("labelPublicIds", validLabelIds);
      }
    }
  }, [
    boardData?.labels,
    labelPublicIds,
    modalStates.NEW_LABEL_CREATED,
    clearModalState,
    setValue,
  ]);

  const createCard = useMutation({
    mutationFn: createCardFromInput,
    onMutate: async (args) => {
      await boardCache.cancel();

      const currentState = boardCache.getData(queryParams);

      boardCache.setData(queryParams, (oldBoard) => {
        if (!oldBoard) return oldBoard;

        const updatedLists = oldBoard.lists.map((list) => {
          if (list.publicId === args.listPublicId) {
            const newCard = {
              publicId: `PLACEHOLDER_${generateUID()}`,
              title: args.title,
              listId: 2,
              description: "",
              dueDate: args.dueDate?.toISOString() ?? null,
              completedAt: null,
              coverUrl: null,
              cardNumber: null,
              comments: [],
              checklists: [],
              attachments: [],
              summary: {
                hasDescription: false,
                attachmentCount: 0,
                hasComments: false,
                checklistItemCount: 0,
                completedChecklistItemCount: 0,
              },
              labelPublicIds: args.labelPublicIds,
              memberPublicIds: args.memberPublicIds,
              agentPublicIds: args.agentPublicIds ?? [],
              _filteredLabels: labelPublicIds.map((id) => ({ publicId: id })),
              _filteredMembers: memberPublicIds.map((id) => ({ publicId: id })),
              index: position === "start" ? 0 : list.cards.length,
            };

            const updatedCards =
              position === "start"
                ? [newCard, ...list.cards]
                : [...list.cards, newCard];
            return { ...list, cards: updatedCards };
          }
          return list;
        });

        return { ...oldBoard, lists: updatedLists };
      });

      return { previousState: currentState };
    },
    onError: (error, _newList, context) => {
      boardCache.setData(queryParams, context?.previousState);
      showPopup({
        header: t`Unable to create card`,
        message: getApiFieldError(error, "title")
          ? `${t`Title`}: ${getApiFieldError(error, "title")}`
          : t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
  });

  useEffect(() => {
    // Whatever opened the form may take the focus back as it closes.
    const frame = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  // As tall as its text.
  useEffect(() => {
    const element = titleRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [title]);

  // Paused members can't be assigned or mentioned on new cards.
  const assignableMembers =
    boardData?.workspace.members.filter(
      (member) => member.status !== "paused",
    ) ?? [];
  const members = getCardMemberOptions(
    assignableMembers.map((member) => ({
      ...member,
      user: member.user && {
        ...member.user,
        id: null,
        image: member.user.image ?? null,
      },
    })),
    memberPublicIds,
  );
  const agents = getCardAgentOptions(boardData?.agents ?? [], agentPublicIds);

  const uploadAttachments = async (cardPublicId: string, files: File[]) => {
    let failedCount = 0;

    for (const file of files) {
      try {
        const response = await uploadFile(
          `/cards/${encodeURIComponent(cardPublicId)}/attachments`,
          file,
          file.name,
        );
        if (!response.ok) failedCount++;
      } catch {
        failedCount++;
      }
    }

    return failedCount;
  };

  const onSubmit = async (
    { isCreateAnotherEnabled: createsAnother, ...data }: NewCardFormInput,
    opens: boolean,
  ) => {
    // The keys that submit it work while it is on its way too.
    if (!data.title.trim() || createCard.isPending) return;

    let newCard;
    try {
      newCard = await createCard.mutateAsync({
        ...data,
        title: data.title.trim(),
        dueDate: data.dueDate ?? null,
      });
    } catch {
      // onError already surfaced the failure; the form stays for a retry.
      return;
    }

    if (opens || !createsAnother) closeModal();
    else {
      const next = {
        title: "",
        description: "",
        listPublicId: data.listPublicId,
        labelPublicIds: [],
        memberPublicIds: [],
        agentPublicIds: [],
        isCreateAnotherEnabled: true,
        position,
        dueDate: null,
      };
      reset(next);
      saveFormState(next);
      saveFiles({ files: [] });
      titleRef.current?.focus();
    }
    if (opens) onOpenCard(newCard.publicId);

    await boardCache.invalidate(queryParams.boardPublicId);
    const shown = boardCache.getData(queryParams);
    if (!opens && shown && !findCardInList(shown, newCard.publicId))
      showPopup({
        header: t`Card added`,
        message: t`You can't see it here because of the board's filters.`,
        icon: "success",
      });
    if (files.length === 0) return;

    const failedCount = await uploadAttachments(newCard.publicId, files);
    if (failedCount > 0) {
      showPopup({
        header: t`Some attachments failed`,
        message: t`The card was created, but ${failedCount} of ${files.length} attachments could not be uploaded.`,
        icon: "error",
      });
    }
    await Promise.all([
      invalidateCard(cardCache, newCard.publicId),
      boardCache.invalidate(queryParams.boardPublicId),
    ]);
  };

  const submit = (opens = false) =>
    void handleSubmit((data) => onSubmit(data, opens))();

  const { ref: registerTitle, ...titleProps } = register("title");
  const isUnready = !title.trim() || createCard.isPending;

  return (
    <form
      {...dropProps}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
        // The description submits it by itself.
        if (e.defaultPrevented) return;
        e.preventDefault();
        submit();
      }}
      className="relative"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div className="px-5 pt-4">
        <h2 className="sr-only">{t`New card`}</h2>
        <div className="flex items-start gap-3">
          <textarea
            {...titleProps}
            ref={(element) => {
              registerTitle(element);
              titleRef.current = element;
            }}
            rows={1}
            aria-label={t`Card title`}
            placeholder={t`Card title`}
            maxLength={2000}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              submit();
            }}
            className="block min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent p-0 text-[20px] leading-[28px] font-bold tracking-tight wrap-anywhere text-light-1000 placeholder:text-light-800 focus:ring-0 dark:text-dark-1000 dark:placeholder:text-dark-800"
          />
          <button
            type="button"
            aria-label={t`Close`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-light-900 hover:bg-light-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700"
            onClick={() => closeModal()}
          >
            <HiXMark className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-0.5">
          <PropertyRow label={t`List`}>
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <ListField
                  lists={
                    boardData?.lists.map((list) => ({
                      key: list.publicId,
                      value: list.name,
                      selected: list.publicId === selectedListPublicId,
                    })) ?? []
                  }
                  onSelect={(key) => setValue("listPublicId", key)}
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setValue("position", position === "start" ? "end" : "start")
                }
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
              >
                {position === "start" ? (
                  <>
                    <HiOutlineBarsArrowUp className="h-4 w-4" />
                    {t`Top of list`}
                  </>
                ) : (
                  <>
                    <HiOutlineBarsArrowDown className="h-4 w-4" />
                    {t`Bottom of list`}
                  </>
                )}
              </button>
            </div>
          </PropertyRow>
          {!isTemplate && (
            <PropertyRow label={t`Assignees`}>
              <AssigneeField
                options={[...members, ...agents]}
                onToggle={(key, on) =>
                  agents.some((option) => option.key === key)
                    ? setValue(
                        "agentPublicIds",
                        toggled(agentPublicIds, key, on),
                      )
                    : setValue(
                        "memberPublicIds",
                        toggled(memberPublicIds, key, on),
                      )
                }
              />
            </PropertyRow>
          )}
          <PropertyRow label={t`Due date`}>
            <DueDateField
              dueDate={dueDate ?? null}
              onChange={(date) => setValue("dueDate", date)}
            />
          </PropertyRow>
          <PropertyRow label={t`Labels`}>
            <LabelField
              options={
                boardData?.labels.map((label) => ({
                  key: label.publicId,
                  value: label.name,
                  selected: labelPublicIds.includes(label.publicId),
                  leftIcon: <LabelIcon colourCode={label.colourCode} />,
                })) ?? []
              }
              onToggle={(key, on) =>
                setValue("labelPublicIds", toggled(labelPublicIds, key, on))
              }
              onCreate={() => openModal("NEW_LABEL")}
              onEdit={(labelPublicId) => openModal("EDIT_LABEL", labelPublicId)}
            />
          </PropertyRow>
        </div>

        <h3 className="mt-4 mb-1.5 text-[13px] text-light-900 dark:text-dark-900">
          {t`Description`}
        </h3>
        <div
          className={twMerge(
            cardTextClass,
            "max-h-56 min-h-24 overflow-y-auto rounded-md border border-light-600 px-3 py-2 focus-within:border-light-800 dark:border-dark-600 dark:focus-within:border-dark-800",
          )}
        >
          <Editor
            content={description}
            onChange={(value) => setValue("description", value)}
            onSubmit={() => submit()}
            workspaceMembers={assignableMembers.map((member) => ({
              publicId: member.publicId,
              email: member.email,
              user: member.user
                ? {
                    id: member.publicId,
                    name: member.user.name,
                    image: member.user.image ?? null,
                  }
                : null,
            }))}
            enableYouTubeEmbed={false}
          />
        </div>

        {!isTemplate && (
          <div className="mt-3">
            {files.length > 0 && (
              <ul className="mb-1 max-h-40 overflow-y-auto">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${index}`}
                    className="flex h-8 items-center gap-2 text-[13px] text-light-1000 dark:text-dark-1000"
                  >
                    <HiOutlinePaperClip className="h-4 w-4 shrink-0 text-light-900 dark:text-dark-900" />
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        saveFiles({
                          files: files.filter((_, other) => other !== index),
                        })
                      }
                      aria-label={t`Remove file`}
                      className="rounded-md p-1 text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-300"
                    >
                      <HiXMark size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="-ml-2 flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-light-900 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000"
            >
              <HiOutlinePaperClip className="h-4 w-4" />
              {t`Attach files, or drop them here`}
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-light-400 px-5 py-4 dark:border-dark-400">
        <Toggle
          label={t`Create another`}
          isChecked={isCreateAnotherEnabled}
          onChange={() =>
            setValue("isCreateAnotherEnabled", !isCreateAnotherEnabled)
          }
        />
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            type="button"
            onClick={() => submit(true)}
            disabled={isUnready}
          >
            {t`Create and open`}
          </Button>
          <Button size="sm" type="submit" disabled={isUnready}>
            {t`Create card`}
          </Button>
        </div>
      </div>

      {isOver && <FileDropOverlay />}
    </form>
  );
}
