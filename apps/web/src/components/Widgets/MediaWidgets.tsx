import type { SyntheticEvent } from "react";
import { t } from "@lingui/core/macro";
import { useRef, useState } from "react";
import { HiPause, HiPlay } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";
import { embedOf } from "@kan/shared/widgets";

import { EmbedFrame } from "./FrameWidgets";
import { mutedClass } from "./styles";
import { useSource } from "./WidgetsContext";

/** For a file that is loading, or that isn't there. */
function NoSource({
  isLoading,
  className,
}: {
  isLoading: boolean;
  className?: string;
}) {
  return isLoading ? (
    <div
      className={twMerge(
        "h-40 animate-pulse rounded-md bg-light-300 dark:bg-dark-300",
        className,
      )}
    />
  ) : (
    <p
      className={twMerge(
        mutedClass,
        "flex min-h-20 items-center justify-center rounded-md bg-light-200 px-4 py-3 text-center dark:bg-dark-200",
        className,
      )}
    >
      {t`This file isn't on the page anymore.`}
    </p>
  );
}

type PictureItem = WidgetOf<"pictures">["items"][number];

function Picture({ item, isOnly }: { item: PictureItem; isOnly: boolean }) {
  const { src, isLoading } = useSource(item);
  const { caption, alt } = item;
  return (
    <figure className="m-0 min-w-0">
      {src ? (
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-md bg-light-200 outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:bg-dark-200 dark:focus-visible:ring-dark-700"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt ?? caption ?? ""}
            loading="lazy"
            className={twMerge(
              "m-0 block w-full",
              isOnly
                ? "mx-auto max-h-[70vh] w-auto max-w-full"
                : "aspect-4/3 object-cover",
            )}
          />
        </a>
      ) : (
        <NoSource isLoading={isLoading} />
      )}
      {caption && (
        <figcaption className={twMerge(mutedClass, "mt-1.5")}>
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

function Compare({ items }: { items: PictureItem[] }) {
  const [place, setPlace] = useState(50);
  const before = useSource(items[0] ?? {});
  const after = useSource(items[1] ?? {});
  if (!before.src || !after.src)
    return <NoSource isLoading={before.isLoading || after.isLoading} />;
  const tagClass =
    "absolute top-2 rounded bg-black/60 px-1.5 py-0.5 text-xs leading-5 text-white";
  return (
    <div className="relative overflow-hidden rounded-md select-none has-focus-visible:ring-2 has-focus-visible:ring-indigo-500">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={after.src}
        alt={items[1]?.alt ?? items[1]?.caption ?? t`After`}
        className="m-0 block w-full"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={before.src}
        alt={items[0]?.alt ?? items[0]?.caption ?? t`Before`}
        className="absolute inset-0 m-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - place}% 0 0)` }}
      />
      <span className={twMerge(tagClass, "left-2")}>
        {items[0]?.caption ?? t`Before`}
      </span>
      <span className={twMerge(tagClass, "right-2")}>
        {items[1]?.caption ?? t`After`}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgb(0_0_0/0.5)]"
        style={{ left: `${place}%` }}
      >
        <span className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-1/2 items-center justify-center rounded-full bg-white text-sm text-neutral-900 shadow-md">
          ↔
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={place}
        aria-label={t`How much of the first picture to show`}
        onChange={(event) => setPlace(Number(event.target.value))}
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}

/** Fork addition. */
export function PicturesWidget({ widget }: { widget: WidgetOf<"pictures"> }) {
  const { items, show } = widget;
  if (show === "compare") return <Compare items={items} />;
  return (
    <div
      className={twMerge(
        "grid gap-3",
        items.length > 1 && "grid-cols-2",
        items.length > 2 && items.length !== 4 && "@[32rem]/widget:grid-cols-3",
        items.length === 4 && "@[40rem]/widget:grid-cols-4",
      )}
    >
      {items.map((item, index) => (
        <Picture key={index} item={item} isOnly={items.length === 1} />
      ))}
    </div>
  );
}

/**
 * What to play. The address of a file is another one each time the page's files
 * are loaded: it is only taken when this one doesn't play, as it starts over.
 */
function usePlayable(widget: { file?: string; url?: string }) {
  const { src, downloadUrl, isLoading } = useSource(widget);
  const id = widget.file ?? widget.url;
  const [held, setHeld] = useState({ id, src });
  const [failed, setFailed] = useState<string | null>(null);
  const isOther = held.id !== id || !held.src || held.src === failed;
  if (isOther && (held.id !== id || held.src !== src)) setHeld({ id, src });
  return {
    src: held.src,
    downloadUrl,
    isLoading,
    hasFailed: !!held.src && held.src === failed,
    fail: () => setFailed(held.src),
  };
}

const DownloadInstead = ({ href }: { href: string }) => (
  <p className={mutedClass}>
    {t`Your browser can't play this file.`}{" "}
    <a href={href} target="_blank" rel="noopener noreferrer">
      {t`Open it on its own`}
    </a>
  </p>
);

/** Fork addition. A file on the page, or a video on the internet. */
export function VideoWidget({ widget }: { widget: WidgetOf<"video"> }) {
  const { src, downloadUrl, isLoading, hasFailed, fail } = usePlayable(widget);
  if (!src)
    return <NoSource isLoading={isLoading} className="aspect-video h-auto" />;
  const player = widget.url ? embedOf(widget.url) : null;
  if (player && player.src !== widget.url)
    return (
      <EmbedFrame
        src={player.src}
        height={player.height}
        title={widget.title ?? t`Video`}
      />
    );
  if (hasFailed) return <DownloadInstead href={downloadUrl ?? src} />;
  return (
    <video
      // Its first picture, as some browsers show none before it plays.
      src={src.includes("#") ? src : `${src}#t=0.001`}
      controls
      playsInline
      preload="metadata"
      aria-label={widget.title}
      onError={fail}
      className="m-0 mx-auto block max-h-[70vh] max-w-full rounded-md bg-black"
    />
  );
}

const clock = (seconds: number) => {
  const whole = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** Fork addition. */
export function AudioWidget({ widget }: { widget: WidgetOf<"audio"> }) {
  const { src, downloadUrl, isLoading, hasFailed, fail } = usePlayable(widget);
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  if (!src) return <NoSource isLoading={isLoading} className="h-12 min-h-12" />;
  const player = widget.url ? embedOf(widget.url) : null;
  if (player && player.src !== widget.url)
    return (
      <EmbedFrame
        src={player.src}
        height={player.src.includes("/track/") ? 152 : player.height}
        title={widget.title ?? t`Audio`}
      />
    );
  if (hasFailed) return <DownloadInstead href={downloadUrl ?? src} />;

  const learnLength = ({ currentTarget }: SyntheticEvent<HTMLAudioElement>) =>
    setLength(currentTarget.duration);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={isPlaying ? t`Pause` : t`Play`}
        onClick={() =>
          isPlaying
            ? audio.current?.pause()
            : // Stopped before it began, or not allowed. A bad file says so itself.
              void audio.current?.play().catch(() => undefined)
        }
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white outline-hidden hover:bg-neutral-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:bg-dark-1000 dark:text-dark-50 dark:ring-offset-dark-100 dark:hover:bg-dark-950"
      >
        {isPlaying ? (
          <HiPause className="h-5 w-5" aria-hidden="true" />
        ) : (
          <HiPlay className="ml-0.5 h-5 w-5" aria-hidden="true" />
        )}
      </button>
      <input
        type="range"
        min={0}
        max={Number.isFinite(length) ? length : 0}
        step={0.1}
        value={at}
        aria-label={t`Where to play from`}
        aria-valuetext={clock(at)}
        onChange={(event) => {
          const to = Number(event.target.value);
          setAt(to);
          if (audio.current) audio.current.currentTime = to;
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full accent-(--series-1) [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-(--series-1) [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-(--series-1)"
        style={{
          background: `linear-gradient(to right, var(--series-1) ${length ? (at / length) * 100 : 0}%, var(--widget-track) 0)`,
        }}
      />
      <span className={twMerge(mutedClass, "shrink-0 tabular-nums")}>
        {clock(at)} / {clock(length)}
      </span>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={learnLength}
        onDurationChange={learnLength}
        onTimeUpdate={({ currentTarget }) => setAt(currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={fail}
      />
    </div>
  );
}
