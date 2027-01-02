import { t } from "@lingui/core/macro";
import { useId, useState } from "react";
import { HiXMark } from "react-icons/hi2";

import { useGetBoards } from "@kan/api-client/hooks";
import { embedOf, parseWidget, widgetBlock } from "@kan/shared/widgets";

import type { SaveWidget } from "./WidgetsContext";
import Button from "~/components/Button";
import { useModal } from "~/providers/modal";

const fieldClass =
  "block w-full rounded-md border-0 bg-transparent px-3 py-1.5 text-sm text-neutral-900 ring-1 ring-light-600 ring-inset placeholder:text-light-800 focus:ring-2 focus:ring-light-700 focus:outline-hidden dark:text-dark-1000 dark:ring-dark-600 dark:placeholder:text-dark-800 dark:focus:ring-dark-700";
const labelClass =
  "block pb-1.5 text-sm font-medium text-neutral-900 dark:text-dark-1000";

type Parts = Record<string, unknown>;

/** Without what wasn't filled in. */
const filled = (parts: Parts) =>
  Object.fromEntries(
    Object.entries(parts).filter(
      ([, value]) => value !== "" && value !== undefined,
    ),
  );

/** With a line for each part, to read and change. */
const spread = (source: string) => {
  try {
    return JSON.stringify(JSON.parse(source), null, 2);
  } catch {
    return source;
  }
};

/**
 * Fork addition. Adds another site or cards from a board, or changes a widget.
 * What agents make is changed as the text it is.
 */
export default function WidgetForm({
  kind,
  source,
  workspacePublicId,
  onSave,
}: {
  /** What to add, without a source. */
  kind?: "embed" | "cards";
  /** The one to change. */
  source?: string;
  workspacePublicId: string;
  onSave: SaveWidget;
}) {
  const id = useId();
  const { closeModal } = useModal();
  const [before] = useState(() => parseWidget(source ?? "").block);
  const old: Parts = before && !("row" in before) ? before : {};
  const shape =
    kind ?? (old.type === "embed" || old.type === "cards" ? old.type : "text");
  const [parts, setParts] = useState<Parts>(old);
  const [text, setText] = useState(() => spread(source ?? ""));
  const [problem, setProblem] = useState<string | null>(null);
  const { data: boards } = useGetBoards(workspacePublicId, undefined, {
    query: { enabled: shape === "cards", select: (res) => res.data.results },
  });
  const set = (part: string, value: unknown) => {
    setProblem(null);
    setParts((now) => ({ ...now, [part]: value }));
  };
  const valueOf = (part: string, other = "") =>
    typeof parts[part] === "string" ? parts[part] : other;

  const save = () => {
    const typed = valueOf("url").trim();
    const url = !typed || typed.includes("://") ? typed : `https://${typed}`;
    const isVideo = embedOf(url).height === "video";
    // A video is as high as it is wide asks for.
    const { height, ...others } = parts;
    const made =
      shape === "text"
        ? text
        : JSON.stringify(
            filled({
              ...others,
              ...(shape === "embed" && isVideo ? {} : { height }),
              ...(shape === "embed"
                ? { type: isVideo ? "video" : "embed", url }
                : { type: "cards" }),
            }),
          );
    const { block, problem } = parseWidget(made);
    if (shape === "embed" && problem)
      return setProblem(t`Give a whole address that starts with https://`);
    if (shape === "cards" && !parts.board)
      return setProblem(t`Choose a board first.`);
    if (!block) return setProblem(problem);
    // Written as agents write it, without the marks of a block around it.
    const isSaved = onSave(
      widgetBlock(block).split("\n").slice(1, -1).join("\n"),
    );
    if (!isSaved)
      return setProblem(
        t`This widget was changed in the meantime. Close this and open it again to see how it is now.`,
      );
    closeModal();
  };

  const heading = source
    ? t`Edit widget`
    : shape === "cards"
      ? t`Add cards from a board`
      : t`Add a website or video`;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="flex items-center justify-between px-5 pt-5">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-dark-1000">
          {heading}
        </h2>
        <button
          type="button"
          aria-label={t`Close`}
          onClick={() => closeModal()}
          className="rounded p-1 hover:bg-light-200 dark:hover:bg-dark-300"
        >
          <HiXMark className="h-5 w-5 text-light-900 dark:text-dark-900" />
        </button>
      </div>
      <div className="space-y-4 px-5 pt-4 pb-5">
        {shape === "embed" && (
          <div>
            <label htmlFor={`${id}-url`} className={labelClass}>
              {t`Address`}
            </label>
            <input
              id={`${id}-url`}
              autoFocus
              inputMode="url"
              value={valueOf("url")}
              onChange={(event) => set("url", event.target.value)}
              placeholder="https://"
              className={fieldClass}
            />
            <p className="mt-1.5 text-xs text-light-900 dark:text-dark-900">
              {t`YouTube, Vimeo, Loom, Figma, Google Docs, Spotify, a map or any site that allows it.`}
            </p>
          </div>
        )}
        {shape === "cards" && (
          <>
            <div>
              <label htmlFor={`${id}-board`} className={labelClass}>
                {t`Board`}
              </label>
              <select
                id={`${id}-board`}
                value={valueOf("board")}
                onChange={(event) => set("board", event.target.value)}
                className={fieldClass}
              >
                <option value="">{t`Choose a board`}</option>
                {boards?.map(({ publicId, name }) => (
                  <option key={publicId} value={publicId}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-which`} className={labelClass}>
                  {t`Which cards`}
                </label>
                <select
                  id={`${id}-which`}
                  value={valueOf("which", "open")}
                  onChange={(event) => set("which", event.target.value)}
                  className={fieldClass}
                >
                  <option value="open">{t`Not done yet`}</option>
                  <option value="late">{t`Late`}</option>
                  <option value="done">{t`Done`}</option>
                  <option value="all">{t`All`}</option>
                </select>
              </div>
              <div>
                <label htmlFor={`${id}-show`} className={labelClass}>
                  {t`Show`}
                </label>
                <select
                  id={`${id}-show`}
                  value={valueOf("show", "list")}
                  onChange={(event) => set("show", event.target.value)}
                  className={fieldClass}
                >
                  <option value="list">{t`The cards`}</option>
                  <option value="count">{t`How many`}</option>
                  <option value="bars">{t`How many in each list`}</option>
                </select>
              </div>
            </div>
          </>
        )}
        {shape === "text" ? (
          <div>
            <label htmlFor={`${id}-text`} className={labelClass}>
              {t`What the widget is made of`}
            </label>
            <textarea
              id={`${id}-text`}
              autoFocus
              rows={16}
              spellCheck={false}
              value={text}
              onChange={(event) => {
                setProblem(null);
                setText(event.target.value);
              }}
              className={`${fieldClass} resize-y font-mono text-xs! leading-5`}
            />
            <p className="mt-1.5 text-xs text-light-900 dark:text-dark-900">
              {t`Change the words or numbers in it. An agent can also do this for you.`}
            </p>
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-title`} className={labelClass}>
              {t`Title (optional)`}
            </label>
            <input
              id={`${id}-title`}
              maxLength={120}
              value={valueOf("title")}
              onChange={(event) => set("title", event.target.value)}
              className={fieldClass}
            />
          </div>
        )}
        {problem && (
          <p
            role="alert"
            className="text-sm break-words text-red-600 dark:text-red-400"
          >
            {problem}
          </p>
        )}
      </div>
      <div className="flex justify-end border-t border-light-600 px-5 py-4 dark:border-dark-600">
        <Button type="submit">{source ? t`Save` : t`Add`}</Button>
      </div>
    </form>
  );
}
