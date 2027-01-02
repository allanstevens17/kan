import type { ReactNode, RefObject } from "react";
import { t } from "@lingui/core/macro";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiOutlineArrowsPointingOut } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { WidgetOf } from "@kan/shared/widgets";
import { useGetPageAttachmentText } from "@kan/api-client/hooks";
import { embedOf } from "@kan/shared/widgets";

import type { FrameTheme } from "./htmlFrame";
import { ownAddresses } from "~/utils/siteUrl";
import { frameDocument } from "./htmlFrame";
import { mutedClass } from "./styles";
import { useSize } from "./useSize";
import { useWidgetsPage } from "./WidgetsContext";

const MIN_HEIGHT = 40;
const MAX_HEIGHT = 4000;
/** A mockup in a browser is never narrower: it is shown smaller instead. */
const BROWSER_WIDTH = 1024;
const MIN_BROWSER_HEIGHT = 300;

/** Read as the frame would. Kan refuses to be shown in one too. */
const isOwnSite = (src: string) => {
  if (!URL.canParse(src, window.location.href)) return true;
  const { origin } = new URL(src, window.location.href);
  return ownAddresses().some(
    (address) => URL.canParse(address) && new URL(address).origin === origin,
  );
};

/** Another site, which keeps its own sign-in and can't take this page over. */
export function EmbedFrame({
  src,
  height,
  title,
}: {
  src: string;
  height: number | "video";
  title: string;
}) {
  // Kan in Kan would have its own origin, and so no wall around it.
  if (isOwnSite(src))
    return (
      <p
        className={mutedClass}
      >{t`A page of Kan can't be shown inside itself.`}</p>
    );
  return (
    <iframe
      src={src}
      title={title}
      loading="lazy"
      allowFullScreen
      allow="fullscreen; picture-in-picture; encrypted-media; clipboard-write"
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
      className={twMerge(
        "block w-full rounded-md border-0 bg-light-200 dark:bg-dark-200",
        height === "video" && "aspect-video",
      )}
      style={height === "video" ? undefined : { height }}
    />
  );
}

/** Fork addition. */
export function EmbedWidget({ widget }: { widget: WidgetOf<"embed"> }) {
  const { src, height } = embedOf(widget.url);
  const site = new URL(widget.url).hostname.replace(/^www\./, "");
  return (
    <>
      <EmbedFrame
        src={src}
        height={widget.height ?? height}
        title={widget.title ?? site}
      />
      <p className={twMerge(mutedClass, "mt-1.5")}>
        <a
          href={widget.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-normal! text-inherit! underline-offset-2 hover:underline"
        >
          {t`Open on ${site}`}
        </a>
      </p>
    </>
  );
}

function BrowserWindow({
  address,
  frame,
  children,
}: {
  address?: string;
  frame: RefObject<HTMLIFrameElement | null>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-light-600 shadow-sm dark:border-dark-500">
      <div className="flex items-center gap-3 border-b border-light-600 bg-light-300 px-3 py-2 dark:border-dark-500 dark:bg-dark-300">
        <span aria-hidden="true" className="flex w-10 gap-1.5">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className="h-2.5 w-2.5 rounded-full bg-light-700 dark:bg-dark-600"
            />
          ))}
        </span>
        <span className="min-w-0 flex-1 truncate rounded bg-light-50 px-2 text-center text-xs leading-5 text-light-900 dark:bg-dark-100 dark:text-dark-900">
          {address ?? t`Mockup`}
        </span>
        <span className="flex w-10 justify-end">
          <button
            type="button"
            aria-label={t`Fill the screen`}
            title={t`Fill the screen`}
            onClick={() => {
              const shown = frame.current;
              // Not on every phone.
              if (shown && document.fullscreenEnabled)
                void shown.requestFullscreen();
            }}
            className="rounded p-0.5 text-light-900 outline-hidden hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700"
          >
            <HiOutlineArrowsPointingOut
              className="h-4 w-4"
              aria-hidden="true"
            />
          </button>
        </span>
      </div>
      {children}
    </div>
  );
}

function OwnFrame({
  html,
  widget,
}: {
  html: string;
  widget: WidgetOf<"html">;
}) {
  const { resolvedTheme } = useTheme();
  const theme: FrameTheme = resolvedTheme === "dark" ? "dark" : "light";
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(MIN_HEIGHT * 3);
  const [failed, setFailed] = useState({ source: "", why: "" });
  const { ref: room, width } = useSize();
  // A change of theme is told to it, so that it doesn't start over.
  const [firstTheme] = useState(theme);
  const isMockup = !!widget.frame;
  const sendsHeight = !isMockup && !widget.height;
  const source = useMemo(
    () =>
      frameDocument({
        html,
        data: widget.data,
        theme: firstTheme,
        isMockup,
        sendsHeight,
      }),
    [html, widget.data, firstTheme, isMockup, sendsHeight],
  );

  const shownSource = useRef(source);
  useEffect(() => {
    shownSource.current = source;
  }, [source]);
  useEffect(() => {
    const hear = ({ source, data }: MessageEvent<unknown>) => {
      if (!source || source !== frame.current?.contentWindow) return;
      const { kanHeight: sent, kanError } = (data ?? {}) as {
        kanHeight?: unknown;
        kanError?: unknown;
      };
      if (typeof kanError === "string")
        setFailed({ source: shownSource.current, why: kanError.slice(0, 300) });
      if (sendsHeight && typeof sent === "number" && Number.isFinite(sent))
        setHeight(Math.min(Math.max(sent, MIN_HEIGHT), MAX_HEIGHT));
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [sendsHeight]);

  const tellTheme = () =>
    frame.current?.contentWindow?.postMessage({ kanTheme: theme }, "*");
  useEffect(tellTheme, [theme]);

  const isBrowser = widget.frame === "browser";
  const scale = isBrowser && width ? Math.min(width / BROWSER_WIDTH, 1) : 1;
  const browserHeight = widget.height ?? 560;
  const shownHeight = isBrowser
    ? Math.max(browserHeight * scale, MIN_BROWSER_HEIGHT)
    : (widget.height ?? (widget.frame === "phone" ? 720 : height));

  const { why } = failed;
  const shown = (
    <iframe
      ref={frame}
      srcDoc={source}
      onLoad={tellTheme}
      title={widget.title ?? t`Widget`}
      allowFullScreen
      allow="fullscreen; clipboard-write"
      referrerPolicy="no-referrer"
      // Never allow-same-origin: what is in it could then read Kan.
      sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
      className={twMerge(
        "block w-full border-0",
        isMockup && "bg-white",
        isBrowser && "absolute top-0 left-0 origin-top-left",
      )}
      style={{
        height: shownHeight / scale,
        ...(scale < 1 && {
          width: BROWSER_WIDTH,
          transform: `scale(${scale})`,
        }),
        // Otherwise it isn't see-through in the dark.
        colorScheme: isMockup ? "light" : theme,
      }}
    />
  );

  return (
    <>
      {isBrowser ? (
        <BrowserWindow address={widget.address} frame={frame}>
          <div
            ref={room}
            // Without a width of its own, the limits on its height would hold
            // the width back too.
            className="relative w-full"
            // The same height as worked out above, but known to the browser
            // before the width is measured. Otherwise Chrome can keep the
            // room of the first, higher one.
            style={{
              aspectRatio: `${BROWSER_WIDTH} / ${browserHeight}`,
              minHeight: MIN_BROWSER_HEIGHT,
              maxHeight: Math.max(browserHeight, MIN_BROWSER_HEIGHT),
            }}
          >
            {shown}
          </div>
        </BrowserWindow>
      ) : (
        shown
      )}
      {failed.source === source && (
        // Whoever made it can't see its console.
        <p className={twMerge(mutedClass, "px-0.5 break-words")}>
          {t`Something in this widget doesn't work: ${why}`}
        </p>
      )}
    </>
  );
}

/** Fork addition. What an agent wrote itself, closed off from Kan. */
export function HtmlWidget({ widget }: { widget: WidgetOf<"html"> }) {
  const page = useWidgetsPage();
  const { file } = widget;
  const { data, isError } = useGetPageAttachmentText(
    page?.pagePublicId ?? "",
    file ?? "",
    {
      query: {
        enabled: !!file && !!page,
        select: (res) => res.data.text,
        retry: false,
        // A file never changes: another one has another ID.
        staleTime: Infinity,
      },
    },
  );
  const html = widget.html ?? data;
  if (html === undefined)
    return isError || !page ? (
      <p className={mutedClass}>{t`This file isn't on the page anymore.`}</p>
    ) : (
      <div className="h-40 animate-pulse rounded-md bg-light-300 dark:bg-dark-300" />
    );
  const shown = <OwnFrame html={html} widget={widget} />;
  if (widget.frame === "phone")
    return (
      <div className="mx-auto w-full max-w-[382px] overflow-hidden rounded-[2.25rem] border-[7px] border-neutral-800 bg-white shadow-md dark:border-dark-500">
        {shown}
      </div>
    );
  return shown;
}
