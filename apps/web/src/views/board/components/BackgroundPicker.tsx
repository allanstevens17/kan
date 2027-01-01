import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  HiCheck,
  HiChevronLeft,
  HiMagnifyingGlass,
  HiOutlinePlus,
  HiOutlineTrash,
  HiXMark,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { UpdateBoardDto } from "@kan/api-client/hooks";
import type { BoardGradient, BoardSolidColour } from "@kan/shared/constants";
import {
  getBackgroundPhotos,
  useGetBackgroundImages,
  useRemoveBackgroundImage,
  useUpdateBoard,
} from "@kan/api-client/hooks";
import {
  boardGradients,
  boardSolidColours,
  starterPhotos,
} from "@kan/shared/constants";

import type { BoardBackground } from "~/utils/boardBackground";
import Button from "~/components/Button";
import LoadingSpinner from "~/components/LoadingSpinner";
import { useClickOutside } from "~/hooks/useClickOutside";
import { useEventListener } from "~/hooks/useEventListener";
import { usePermissions } from "~/hooks/usePermissions";
import { usePopup } from "~/providers/popup";
import { getApiErrorStatus } from "~/utils/apiError";
import {
  backgroundStyle,
  isSameBackground,
  photographerUrl,
} from "~/utils/boardBackground";
import { useBoardCache } from "~/utils/boardCache";
import { prepareBackgroundImage } from "~/utils/prepareBackgroundImage";
import { uploadFile } from "~/utils/uploadFile";

// Fork addition: choose what a board is drawn on. The panel leaves the board
// in view, so each choice shows behind it straight away.

type View = "main" | "photos" | "colors";

const THUMB_WIDTH = 400;

const gradientName = (key: BoardGradient) => {
  switch (key) {
    case "bubble":
      return t`Midnight`;
    case "snow":
      return t`Snow`;
    case "ocean":
      return t`Ocean`;
    case "crystal":
      return t`Crystal`;
    case "rainbow":
      return t`Rainbow`;
    case "peach":
      return t`Peach`;
    case "flower":
      return t`Flower`;
    case "earth":
      return t`Earth`;
    case "alien":
      return t`Slate`;
    case "volcano":
      return t`Volcano`;
  }
};

const colourName = (key: BoardSolidColour) => {
  switch (key) {
    case "blue":
      return t`Blue`;
    case "orange":
      return t`Orange`;
    case "green":
      return t`Green`;
    case "red":
      return t`Red`;
    case "purple":
      return t`Purple`;
    case "pink":
      return t`Pink`;
    case "lime":
      return t`Lime`;
    case "sky":
      return t`Sky`;
    case "gray":
      return t`Gray`;
  }
};

const iconButtonClass =
  "flex h-7 w-7 items-center justify-center rounded-[5px] text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-400";

const toInput = (
  background: BoardBackground | null,
): UpdateBoardDto["background"] => {
  if (background?.type === "photo")
    return { type: "photo", photoId: background.photoId };
  if (background?.type === "upload")
    return { type: "upload", imagePublicId: background.imagePublicId };
  return background;
};

function Tile({
  background,
  label,
  selected,
  onSelect,
  className,
}: {
  background: BoardBackground;
  label: string;
  selected: boolean;
  onSelect: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      style={backgroundStyle(background, THUMB_WIDTH)}
      className={twMerge(
        "flex h-[88px] w-full items-center justify-center rounded-lg ring-offset-2 ring-offset-white transition hover:brightness-90 focus-visible:ring-2 focus-visible:ring-light-800 dark:ring-offset-dark-300 dark:focus-visible:ring-dark-900",
        className,
      )}
    >
      {selected && (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white">
          <HiCheck className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

const usePhotos = (query: string) =>
  useInfiniteQuery({
    queryKey: ["background-photos", query],
    queryFn: ({ pageParam }) =>
      getBackgroundPhotos({ ...(query && { query }), page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, _pages, page) =>
      last.data.hasMore ? page + 1 : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60 * 60_000,
    retry: false,
  });

function PhotoGrid({
  current,
  onSelect,
}: {
  current: BoardBackground | null;
  onSelect: (background: BoardBackground) => void;
}) {
  const [query, setQuery] = useState("");
  const {
    data,
    error,
    isPending,
    isPlaceholderData,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = usePhotos(query);
  // Read from the starter set, so a failed search leaves the search box there.
  const starters = usePhotos("");

  const photos = data?.pages.flatMap((page) => page.data.results) ?? [];
  const searchEnabled = starters.data?.pages[0]?.data.searchEnabled ?? false;

  return (
    <>
      {searchEnabled && (
        // Searches on Enter, not on each letter: Unsplash allows a set number an hour.
        <form
          role="search"
          className="relative mb-3"
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get("query");
            setQuery(typeof value === "string" ? value.trim() : "");
          }}
        >
          <HiMagnifyingGlass
            className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-light-900 dark:text-dark-900"
            aria-hidden="true"
          />
          <input
            type="search"
            name="query"
            enterKeyHint="search"
            maxLength={100}
            placeholder={t`Search photos`}
            aria-label={t`Search photos`}
            className="w-full rounded-md border border-light-600 bg-transparent py-1.5 pr-2 pl-8 text-sm text-light-1000 focus:border-light-800 focus:ring-0 dark:border-dark-600 dark:text-dark-1000 dark:focus:border-dark-800"
          />
        </form>
      )}
      {error && (
        <p
          role="alert"
          className="mb-3 text-xs text-light-900 dark:text-dark-900"
        >
          {getApiErrorStatus(error) === 429
            ? t`Photo search has reached its hourly limit. Try again later.`
            : t`Photos could not be loaded. Try again later.`}
        </p>
      )}
      {isPending && (
        <div className="flex justify-center py-6 text-light-900 dark:text-dark-900">
          <LoadingSpinner />
        </div>
      )}
      {!isPending && !error && photos.length === 0 && (
        <p className="py-6 text-center text-xs text-light-900 dark:text-dark-900">
          {t`No photos found`}
        </p>
      )}
      <div
        className={twMerge(
          "grid grid-cols-2 gap-2.5",
          isPlaceholderData && "opacity-60",
        )}
      >
        {photos.map((photo) => {
          const background = { type: "photo" as const, ...photo };
          return (
            <div key={photo.photoId} className="min-w-0">
              <Tile
                background={background}
                label={t`Photo by ${photo.authorName}`}
                selected={isSameBackground(current, background)}
                onSelect={() => onSelect(background)}
              />
              <PhotoCredit photo={photo} className="mt-1 block truncate" />
            </div>
          );
        })}
      </div>
      {hasNextPage && (
        <div className="mt-3">
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            isLoading={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {t`Show more`}
          </Button>
        </div>
      )}
      <p className="mt-3 text-[11px] text-light-900 dark:text-dark-900">
        <a
          href="https://unsplash.com/?utm_source=kan&utm_medium=referral"
          target="_blank"
          rel="noreferrer"
          className="hover:underline"
        >
          {t`Photos from Unsplash`}
        </a>
      </p>
    </>
  );
}

function PhotoCredit({
  photo,
  className,
}: {
  photo: { authorName: string; authorUsername: string };
  className?: string;
}) {
  return (
    <a
      href={photographerUrl(photo.authorUsername)}
      target="_blank"
      rel="noreferrer"
      className={twMerge(
        "text-[11px] text-light-900 hover:underline dark:text-dark-900",
        className,
      )}
    >
      {photo.authorName}
    </a>
  );
}

function CategoryButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="group text-center">
      <span className="block h-[88px] overflow-hidden rounded-lg transition group-hover:brightness-90">
        {children}
      </span>
      <span className="mt-1.5 block text-xs text-light-1000 dark:text-dark-950">
        {label}
      </span>
    </button>
  );
}

export default function BackgroundPicker({
  boardPublicId,
  background,
  onClose,
}: {
  boardPublicId: string;
  background: BoardBackground | null;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>("main");
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const { canDeleteBoard } = usePermissions();

  useClickOutside(panelRef, onClose);

  // For when focus is outside the panel; inside, its own handler answers.
  useEventListener("keydown", (event) => {
    if (event.key === "Escape") onClose();
  });

  useEffect(() => {
    // The menu that opened this takes focus back as it closes, so go after it.
    const timer = setTimeout(() => closeRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  const images = useGetBackgroundImages(boardPublicId, {
    query: { select: (res) => res.data.results },
  });

  const updateBoard = useUpdateBoard({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Unable to change background`,
          message: t`Please try again later.`,
          icon: "error",
        }),
      onSettled: () =>
        Promise.all([
          boardCache.invalidate(boardPublicId),
          boardCache.invalidateLists(),
        ]),
    },
  });

  const select = (next: BoardBackground | null) => {
    void boardCache.cancel(boardPublicId);
    boardCache.patchBoard(boardPublicId, { background: next });
    updateBoard.mutate({ boardPublicId, data: { background: toInput(next) } });
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const image = await prepareBackgroundImage(file);
      const response = await uploadFile(
        `/boards/${boardPublicId}/backgrounds`,
        image,
        "background.jpg",
      );
      if (!response.ok) throw new Error(`Upload failed: ${response.status}`);
      return (await response.json()) as {
        imagePublicId: string;
        url: string | null;
      };
    },
    onSuccess: async (image) => {
      select({ type: "upload", ...image });
      await images.refetch();
    },
    onError: () =>
      showPopup({
        header: t`Unable to upload image`,
        message: t`Check that the file is a picture, then try again.`,
        icon: "error",
      }),
  });

  const removeImage = useRemoveBackgroundImage({
    mutation: {
      onSuccess: () => images.refetch(),
      onError: () =>
        showPopup({
          header: t`Unable to remove image`,
          message: t`Please try again later.`,
          icon: "error",
        }),
    },
  });

  const title =
    view === "photos"
      ? t`Photos`
      : view === "colors"
        ? t`Colors`
        : t`Change background`;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t`Change background`}
      onKeyDown={(event) => {
        // Keeps board shortcuts from firing while someone types a search.
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
      className="absolute top-3 right-3 z-50 flex max-h-[calc(100%-1.5rem)] w-[340px] max-w-[calc(100%-1.5rem)] flex-col rounded-lg border border-light-200 bg-white shadow-xl ring-1 ring-black/5 dark:border-dark-400 dark:bg-dark-300"
    >
      <div className="grid grid-cols-[28px_1fr_28px] items-center px-3 pt-3 pb-2">
        {view === "main" ? (
          <span />
        ) : (
          <button
            type="button"
            onClick={() => setView("main")}
            aria-label={t`Back`}
            className={iconButtonClass}
          >
            <HiChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <h2 className="text-center text-sm font-bold text-light-1000 dark:text-dark-1000">
          {title}
        </h2>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t`Close`}
          className={iconButtonClass}
        >
          <HiXMark className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 overflow-y-auto px-3 pt-1 pb-3">
        {view === "photos" && (
          <PhotoGrid current={background} onSelect={select} />
        )}

        {view === "colors" && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              {boardGradients.map((key) => {
                const option = { type: "gradient" as const, key };
                return (
                  <Tile
                    key={key}
                    background={option}
                    label={gradientName(key)}
                    selected={isSameBackground(background, option)}
                    onSelect={() => select(option)}
                  />
                );
              })}
            </div>
            <div className="my-3 border-t border-light-200 dark:border-dark-400" />
            <div className="grid grid-cols-5 gap-2.5">
              {boardSolidColours.map((key) => {
                const option = { type: "colour" as const, key };
                return (
                  <Tile
                    key={key}
                    background={option}
                    label={colourName(key)}
                    selected={isSameBackground(background, option)}
                    onSelect={() => select(option)}
                    className="h-[52px] rounded-md"
                  />
                );
              })}
            </div>
          </>
        )}

        {view === "main" && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <CategoryButton
                label={t`Photos`}
                onClick={() => setView("photos")}
              >
                <span className="grid h-full grid-cols-2 grid-rows-2 gap-0.5">
                  {starterPhotos.slice(0, 4).map((photo) => (
                    <span
                      key={photo.photoId}
                      style={backgroundStyle({ type: "photo", ...photo }, 200)}
                    />
                  ))}
                </span>
              </CategoryButton>
              <CategoryButton
                label={t`Colors`}
                onClick={() => setView("colors")}
              >
                <span className="grid h-full grid-cols-2 grid-rows-2 gap-0.5">
                  {(["crystal", "peach", "earth", "ocean"] as const).map(
                    (key) => (
                      <span
                        key={key}
                        style={backgroundStyle({ type: "gradient", key }, 200)}
                      />
                    ),
                  )}
                </span>
              </CategoryButton>
            </div>

            {background?.type === "photo" && (
              <p className="mt-3 text-[11px] text-light-900 dark:text-dark-900">
                {t`Photo by`} <PhotoCredit photo={background} />
              </p>
            )}

            <div className="my-3 border-t border-light-200 dark:border-dark-400" />
            <h3 className="mb-2 text-xs font-bold text-light-1000 dark:text-dark-1000">
              {t`Custom`}
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={upload.isPending}
                aria-label={t`Upload an image`}
                title={t`Upload an image`}
                className="flex h-[88px] items-center justify-center rounded-lg bg-light-200 text-light-900 hover:bg-light-300 dark:bg-dark-400 dark:text-dark-900 dark:hover:bg-dark-500"
              >
                {upload.isPending ? (
                  <LoadingSpinner />
                ) : (
                  <HiOutlinePlus className="h-6 w-6" aria-hidden="true" />
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // Lets the same file be chosen again after a failed try.
                  event.target.value = "";
                  if (file) upload.mutate(file);
                }}
              />
              {images.data?.map((image) => {
                const option = { type: "upload" as const, ...image };
                return (
                  <div key={image.imagePublicId} className="group relative">
                    <Tile
                      background={option}
                      label={t`Uploaded image`}
                      selected={isSameBackground(background, option)}
                      onSelect={() => select(option)}
                    />
                    {canDeleteBoard && (
                      <button
                        type="button"
                        onClick={() =>
                          removeImage.mutate({
                            boardPublicId,
                            imagePublicId: image.imagePublicId,
                          })
                        }
                        disabled={removeImage.isPending}
                        aria-label={t`Remove from uploads`}
                        title={t`Remove from uploads`}
                        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/60 text-white hover:bg-black/80 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                      >
                        <HiOutlineTrash
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {background && (
              <div className="mt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onClick={() => select(null)}
                >
                  {t`Remove background`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
