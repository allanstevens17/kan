import Image from "next/image";
import { Dialog, Transition } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { format, isSameYear } from "date-fns";
import { Fragment, useEffect, useState } from "react";
import {
  HiArrowDownTray,
  HiChevronLeft,
  HiChevronRight,
  HiEllipsisHorizontal,
  HiOutlineDocumentText,
  HiOutlinePhoto,
  HiOutlineTrash,
  HiXMark,
} from "react-icons/hi2";

import { useDeleteAttachment } from "@kan/api-client/hooks";

import Dropdown from "~/components/Dropdown";
import LoadingSpinner from "~/components/LoadingSpinner";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

interface Attachment {
  publicId: string;
  contentType: string;
  url: string | null;
  downloadUrl?: string | null;
  originalFilename: string | null;
  size?: number | null;
  createdAt?: string;
}

// More than this and the rest wait behind a button.
const SHOWN_AT_FIRST = 6;

export function AttachmentThumbnails({
  attachments,
  cardPublicId,
  isReadOnly = false,
  canDelete = !isReadOnly,
  coverPublicId,
  onSetCover,
  uploading = [],
}: {
  attachments?: Attachment[];
  cardPublicId: string;
  isReadOnly?: boolean;
  canDelete?: boolean;
  /** The attachment shown across the top of the card. */
  coverPublicId?: string | null;
  onSetCover?: (attachmentPublicId: string | null) => void;
  /** Names of files still on their way up. */
  uploading?: string[];
}) {
  const { showPopup } = usePopup();
  const cardCache = useCardCache();
  const [showsAll, setShowsAll] = useState(false);
  const imageAttachments =
    attachments?.filter(
      (attachment) =>
        attachment.contentType.startsWith("image/") && attachment.url,
    ) ?? [];

  const files = attachments?.filter(({ url }) => url) ?? [];

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const deleteAttachment = useDeleteAttachment({
    mutation: {
      onMutate: async (args) => {
        if (isReadOnly) return;

        await cardCache.byId.cancel({ cardPublicId });
        const currentState = cardCache.byId.getData({ cardPublicId });

        cardCache.byId.setData({ cardPublicId }, (oldCard) => {
          if (!oldCard) return oldCard;
          const updatedAttachments = oldCard.attachments.filter(
            (attachment) => attachment.publicId !== args.attachmentPublicId,
          );
          return {
            ...oldCard,
            attachments: updatedAttachments,
            cover:
              oldCard.cover?.attachmentPublicId === args.attachmentPublicId
                ? null
                : oldCard.cover,
          };
        });

        return { previousState: currentState };
      },
      onError: (_error, _args, context) => {
        if (isReadOnly) return;
        cardCache.byId.setData({ cardPublicId }, context?.previousState);
        showPopup({
          header: t`Unable to delete attachment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSuccess: () => {
        if (isReadOnly) return;
        setSelectedIndex(null);
      },
      onSettled: async () => {
        if (isReadOnly) return;
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });

  useEffect(() => {
    if (selectedIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedIndex(null);
      } else if (e.key === "ArrowLeft") {
        setSelectedIndex((prev) => {
          if (prev === null) return null;
          return prev === 0 ? imageAttachments.length - 1 : prev - 1;
        });
      } else if (e.key === "ArrowRight") {
        setSelectedIndex((prev) => {
          if (prev === null) return null;
          return prev === imageAttachments.length - 1 ? 0 : prev + 1;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIndex, imageAttachments.length]);

  if (files.length === 0 && uploading.length === 0) {
    return null;
  }

  const openViewer = (index: number) => {
    setSelectedIndex(index);
  };

  const closeViewer = () => {
    setSelectedIndex(null);
  };

  const goToPrevious = () => {
    if (selectedIndex === null) return;
    const newIndex =
      selectedIndex === 0 ? imageAttachments.length - 1 : selectedIndex - 1;
    setSelectedIndex(newIndex);
  };

  const goToNext = () => {
    if (selectedIndex === null) return;
    const newIndex =
      selectedIndex === imageAttachments.length - 1 ? 0 : selectedIndex + 1;
    setSelectedIndex(newIndex);
  };

  const handleDownload = (attachment: Attachment) => {
    if (!attachment.url) {
      showPopup({
        header: t`Download failed`,
        message: t`No download URL available for this attachment.`,
        icon: "error",
      });
      return;
    }

    const link = document.createElement("a");
    link.href = attachment.downloadUrl ?? attachment.url;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
  };

  const shown =
    showsAll || files.length <= SHOWN_AT_FIRST + 1
      ? files
      : files.slice(0, SHOWN_AT_FIRST);

  const selectedAttachment =
    selectedIndex !== null ? imageAttachments[selectedIndex] : null;

  return (
    <>
      <ul className="-mx-2 flex flex-col">
        {shown.map((attachment) => {
          const imageIndex = imageAttachments.indexOf(attachment);
          return (
            <AttachmentRow
              key={attachment.publicId}
              attachment={attachment}
              isImage={imageIndex >= 0}
              isCover={attachment.publicId === coverPublicId}
              onOpen={() =>
                imageIndex >= 0
                  ? openViewer(imageIndex)
                  : handleDownload(attachment)
              }
              onDownload={() => handleDownload(attachment)}
              onSetCover={isReadOnly ? undefined : onSetCover}
              onDelete={
                !canDelete
                  ? undefined
                  : () =>
                      deleteAttachment.mutate({
                        attachmentPublicId: attachment.publicId,
                      })
              }
            />
          );
        })}
        {uploading.map((name, index) => (
          <li
            key={`${name}-${index}`}
            className="flex items-center gap-3 px-2 py-1.5 text-light-900 dark:text-dark-900"
          >
            <span className={thumbnailClass}>
              <LoadingSpinner size="sm" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] leading-5">
                {name}
              </span>
              <span className="block text-xs">{t`Uploading...`}</span>
            </span>
          </li>
        ))}
      </ul>
      {files.length > shown.length && (
        <button
          type="button"
          onClick={() => setShowsAll(true)}
          className="mt-1 rounded-md py-1 text-xs text-light-900 hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000"
        >
          {t`Show all ${files.length} attachments`}
        </button>
      )}

      <Transition.Root show={selectedIndex !== null} as={Fragment}>
        <Dialog
          as="div"
          className="relative z-50"
          onClose={() => {
            // Dialog closing is handled by the background overlay click
          }}
          static
        >
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div
              className="fixed inset-0 bg-light-50 transition-opacity dark:bg-dark-50"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  closeViewer();
                }
              }}
            />
          </Transition.Child>

          <div className="fixed inset-0 z-10 overflow-y-auto">
            {selectedIndex !== null && selectedAttachment && (
              <div
                className="fixed top-2 left-2 z-20 flex gap-1"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {canDelete && (
                  <button
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      deleteAttachment.mutate({
                        attachmentPublicId: selectedAttachment.publicId,
                      });
                    }}
                    className="rounded-full bg-light-50 p-1.5 text-light-1000 transition-colors hover:bg-light-100 focus:outline-hidden dark:bg-dark-50 dark:text-dark-1000 dark:hover:bg-dark-100"
                    aria-label="Delete image"
                    disabled={deleteAttachment.isPending}
                  >
                    <HiOutlineTrash className="h-4 w-4" />
                  </button>
                )}
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDownload(selectedAttachment);
                  }}
                  className="rounded-full bg-light-50 p-1.5 text-light-1000 transition-colors hover:bg-light-100 focus:outline-hidden dark:bg-dark-50 dark:text-dark-1000 dark:hover:bg-dark-100"
                  aria-label="Download image"
                >
                  <HiArrowDownTray className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="fixed top-2 right-2 z-20 flex gap-1">
              {imageAttachments.length > 1 && selectedIndex !== null && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    goToPrevious();
                  }}
                  className="rounded-full bg-light-50 p-1.5 text-light-1000 transition-colors hover:bg-light-100 focus:outline-hidden dark:bg-dark-50 dark:text-dark-1000 dark:hover:bg-dark-100"
                  aria-label="Previous image"
                >
                  <HiChevronLeft className="h-4 w-4" />
                </button>
              )}

              {imageAttachments.length > 1 && selectedIndex !== null && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    goToNext();
                  }}
                  className="rounded-full bg-light-50 p-1.5 text-light-1000 transition-colors hover:bg-light-100 focus:outline-hidden dark:bg-dark-50 dark:text-dark-1000 dark:hover:bg-dark-100"
                  aria-label="Next image"
                >
                  <HiChevronRight className="h-4 w-4" />
                </button>
              )}

              {selectedIndex !== null && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    closeViewer();
                  }}
                  className="rounded-full bg-light-50 p-1.5 text-light-1000 transition-colors hover:bg-light-100 focus:outline-hidden dark:bg-dark-50 dark:text-dark-1000 dark:hover:bg-dark-100"
                  aria-label="Close"
                >
                  <HiXMark className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex min-h-full items-center justify-center p-4">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel
                  className="relative w-full max-w-7xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {selectedAttachment?.url && (
                    <div className="relative">
                      <div className="relative mx-auto max-h-[90vh] w-full">
                        <Image
                          src={selectedAttachment.url}
                          alt={
                            selectedAttachment.originalFilename ?? "Attachment"
                          }
                          width={1920}
                          height={1080}
                          className="mx-auto max-h-[90vh] w-auto object-contain"
                          unoptimized
                        />
                      </div>

                      {imageAttachments.length > 1 && (
                        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1.5 text-[10px] text-white">
                          {selectedIndex !== null && selectedIndex + 1} /{" "}
                          {imageAttachments.length}
                        </div>
                      )}
                    </div>
                  )}
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition.Root>
    </>
  );
}

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes === 0 || isNaN(bytes)) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i] ?? "B"}`;
}

const thumbnailClass =
  "relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-light-400 bg-light-200 dark:border-dark-400 dark:bg-dark-200";

function AttachmentRow({
  attachment,
  isImage,
  isCover,
  onOpen,
  onDownload,
  onSetCover,
  onDelete,
}: {
  attachment: Attachment;
  isImage: boolean;
  isCover: boolean;
  onOpen: () => void;
  onDownload: () => void;
  onSetCover?: (attachmentPublicId: string | null) => void;
  onDelete?: () => void;
}) {
  const { dateLocale } = useLocalisation();
  const name = attachment.originalFilename ?? t`File`;
  const added = attachment.createdAt ? new Date(attachment.createdAt) : null;
  const extension = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1];
  const details = [
    added &&
      format(added, isSameYear(added, new Date()) ? "do MMM" : "do MMM yyyy", {
        locale: dateLocale,
      }),
    attachment.size ? formatFileSize(attachment.size) : null,
    isCover && t`Cover`,
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-1 rounded-md pr-1 hover:bg-light-200 dark:hover:bg-dark-200">
      <button
        type="button"
        onClick={onOpen}
        aria-label={isImage ? t`View ${name}` : t`Download ${name}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2 py-1.5 text-left"
      >
        <span className={thumbnailClass}>
          {isImage && attachment.url ? (
            <Image
              src={attachment.url}
              alt=""
              fill
              className="object-cover"
              sizes="64px"
            />
          ) : extension ? (
            <span className="text-[11px] font-semibold text-light-900 uppercase dark:text-dark-900">
              {extension}
            </span>
          ) : (
            <HiOutlineDocumentText className="h-5 w-5 text-light-900 dark:text-dark-900" />
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] leading-5 text-light-1000 dark:text-dark-1000">
            {name}
          </span>
          <span className="block truncate text-xs text-light-900 dark:text-dark-900">
            {details.join(" · ")}
          </span>
        </span>
      </button>
      <Dropdown
        ariaLabel={t`Options for ${name}`}
        items={[
          {
            label: t`Download`,
            action: onDownload,
            icon: <HiArrowDownTray />,
          },
          ...(isImage && onSetCover
            ? [
                {
                  label: isCover ? t`Remove cover` : t`Use as cover`,
                  action: () =>
                    onSetCover(isCover ? null : attachment.publicId),
                  icon: <HiOutlinePhoto />,
                },
              ]
            : []),
          ...(onDelete
            ? [
                {
                  label: t`Delete`,
                  action: onDelete,
                  icon: <HiOutlineTrash />,
                  isDanger: true,
                },
              ]
            : []),
        ]}
        buttonClassName="hover:bg-light-300 dark:hover:bg-dark-400"
      >
        <HiEllipsisHorizontal className="h-5 w-5 text-light-900 dark:text-dark-900" />
      </Dropdown>
    </li>
  );
}
