import { z } from "zod";

// Fork addition: widgets on a page. Each is a ```widget block with JSON in the
// page's markdown, so it is saved, copied and kept in the history with it.

export const MAX_ROW = 4;

/** Kan's own IDs. A file is named by its own, so an old version stays as it was. */
const fileId = z
  .string()
  .regex(/^[a-z0-9]{12}$/, "Give the 12-character ID of a file on the page");

const address = z
  .url({ protocol: /^https$/, error: "Give a whole https:// address" })
  // With one slash it counts as one of Kan's own pages, and not as it reads.
  .regex(/^https:\/\/[^/\\\s]/i, "Give a whole https:// address")
  .max(2000);

const words = (max: number) => z.string().trim().min(1).max(max);

const common = {
  name: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9-]{0,39}$/,
      "Use lowercase letters, digits and dashes, 40 at most",
    )
    .optional(),
  title: words(120).optional(),
  note: words(400).optional(),
  /** Beside others, how many shares of the row it takes. */
  span: z.int().min(1).max(3).optional(),
};

const unit = z.string().trim().min(1).max(12).optional();

export const widgetTones = ["neutral", "good", "warning", "bad"] as const;
export type WidgetTone = (typeof widgetTones)[number];
const tone = z.enum(widgetTones);

const numbers = z.strictObject({
  type: z.literal("numbers"),
  ...common,
  items: z
    .array(
      z.strictObject({
        label: words(60),
        value: z.union([z.number(), words(24)]),
        unit,
        /** In percent, unless changeUnit says otherwise. */
        change: z.number().optional(),
        changeUnit: unit,
        versus: words(40).optional(),
        better: z.enum(["up", "down", "neither"]).optional(),
        trend: z.array(z.number()).min(2).max(90).optional(),
        goal: z.number().optional(),
        note: words(120).optional(),
      }),
    )
    .min(1)
    .max(8),
});

const chart = z
  .strictObject({
    type: z.literal("chart"),
    ...common,
    kind: z.enum(["line", "area", "bar", "donut"]),
    labels: z.array(z.string().max(60)).min(1).max(400),
    series: z
      .array(
        z.strictObject({
          label: words(60),
          values: z.array(z.number().nullable()),
        }),
      )
      .min(1)
      .max(8),
    unit,
    stacked: z.boolean().optional(),
    horizontal: z.boolean().optional(),
    goal: z
      .strictObject({ value: z.number(), label: words(40).optional() })
      .optional(),
    height: z.int().min(120).max(600).optional(),
  })
  .check(({ value: it, issues }) => {
    const wrong = (message: string, ...path: (string | number)[]) =>
      issues.push({ code: "custom", message, path, input: it });
    it.series.forEach(({ values }, index) => {
      if (values.length !== it.labels.length)
        wrong(
          `There are ${it.labels.length} labels but ${values.length} values`,
          "series",
          index,
          "values",
        );
    });
    const all = it.series.flatMap(({ values }) => values);
    if (it.kind === "donut") {
      if (it.series.length > 1) wrong("A donut shows one series", "series");
      if (it.labels.length > 8)
        wrong("A donut has 8 parts at most. Use a bar chart", "labels");
      if (all.some((value) => (value ?? 0) < 0))
        wrong("A donut can't show negative values", "series");
    }
    if (it.stacked && all.some((value) => (value ?? 0) < 0))
      wrong("Negative values can't be stacked", "stacked");
    if (it.stacked && it.kind !== "bar" && it.kind !== "area")
      wrong("Only bar and area charts can be stacked", "stacked");
    if (it.horizontal && it.kind !== "bar")
      wrong("Only a bar chart can be horizontal", "horizontal");
  });

const list = z.strictObject({
  type: z.literal("list"),
  ...common,
  items: z
    .array(
      z.strictObject({
        title: words(200),
        note: words(500).optional(),
        value: z.union([z.number(), words(40)]).optional(),
        unit,
        tag: z
          .strictObject({ text: words(30), tone: tone.optional() })
          .optional(),
        url: address.optional(),
      }),
    )
    .min(1)
    .max(50),
});

const callout = z.strictObject({
  type: z.literal("callout"),
  ...common,
  tone: tone.optional(),
  text: words(3000),
});

const cards = z.strictObject({
  type: z.literal("cards"),
  ...common,
  board: z
    .string()
    .regex(/^[a-z0-9]{12}$/, "Give the 12-character ID of a board"),
  show: z.enum(["list", "count", "bars"]).optional(),
  by: z.enum(["list", "label"]).optional(),
  lists: z.array(words(255)).min(1).max(30).optional(),
  labels: z.array(words(255)).min(1).max(30).optional(),
  which: z.enum(["open", "done", "late", "all"]).optional(),
  limit: z.int().min(1).max(50).optional(),
});

const source = { file: fileId.optional(), url: address.optional() };
const hasOneSource = (it: { file?: string; url?: string }) =>
  !it.file !== !it.url;
const ONE_SOURCE = "Give either file or url";

export const MAX_PICTURES = 24;

const pictures = z
  .strictObject({
    type: z.literal("pictures"),
    ...common,
    show: z.enum(["grid", "compare"]).optional(),
    items: z
      .array(
        z
          .strictObject({
            ...source,
            caption: words(200).optional(),
            alt: words(300).optional(),
          })
          .refine(hasOneSource, ONE_SOURCE),
      )
      .min(1)
      .max(MAX_PICTURES),
  })
  .refine((it) => it.show !== "compare" || it.items.length === 2, {
    message: "Comparing takes exactly two pictures: before, then after",
    path: ["items"],
  });

const video = z
  .strictObject({ type: z.literal("video"), ...common, ...source })
  .refine(hasOneSource, ONE_SOURCE);

const audio = z
  .strictObject({ type: z.literal("audio"), ...common, ...source })
  .refine(hasOneSource, ONE_SOURCE);

const height = z.int().min(80).max(2000).optional();

const embed = z.strictObject({
  type: z.literal("embed"),
  ...common,
  url: address,
  height,
});

export const MAX_INLINE_HTML = 40_000;

const html = z
  .strictObject({
    type: z.literal("html"),
    ...common,
    file: fileId.optional(),
    html: z.string().min(1).max(MAX_INLINE_HTML).optional(),
    data: z.json().optional(),
    height,
    frame: z.enum(["browser", "phone"]).optional(),
    address: words(200).optional(),
  })
  .refine((it) => !it.file !== !it.html, "Give either file or html");

const oneSchema = z.discriminatedUnion(
  "type",
  [numbers, chart, list, callout, cards, pictures, video, audio, embed, html],
  {
    error: ({ input }) =>
      input && typeof input === "object" && "type" in input
        ? `There is no widget of type ${JSON.stringify(input.type)}. The types are ${widgetTypes.join(", ")}`
        : `Say which "type" it is: ${widgetTypes.join(", ")}`,
  },
);

export const widgetTypes = [
  "numbers",
  "chart",
  "list",
  "callout",
  "cards",
  "pictures",
  "video",
  "audio",
  "embed",
  "html",
] as const;
export type WidgetType = (typeof widgetTypes)[number];

const rowSchema = z.strictObject({
  row: z.array(oneSchema).min(2).max(MAX_ROW),
});

export type Widget = z.infer<typeof oneSchema>;
export type WidgetRow = z.infer<typeof rowSchema>;
export type WidgetOf<T extends WidgetType> = Extract<Widget, { type: T }>;

/** What one block shows: a widget, or several side by side. */
export type WidgetBlock = Widget | WidgetRow;

export const widgetsOf = (block: WidgetBlock): Widget[] =>
  "row" in block ? block.row : [block];

type Read =
  | { block: WidgetBlock; problem?: undefined }
  | { block?: undefined; problem: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Made from parsed JSON, or what is wrong with it in words for an agent. */
export function readWidget(value: unknown): Read {
  const isRow = isObject(value) && "row" in value;
  const result = (isRow ? rowSchema : oneSchema).safeParse(value);
  if (result.success) return { block: result.data };
  return {
    problem: result.error.issues
      .slice(0, 5)
      .map(({ path, message }) =>
        path.length ? `${path.join(".")}: ${message}` : message,
      )
      .join("; "),
  };
}

export function parseWidget(source: string): Read {
  try {
    return readWidget(JSON.parse(source));
  } catch (error) {
    return {
      problem: `It isn't JSON: ${error instanceof Error ? error.message : "unreadable"}`,
    };
  }
}

const everyBlock = () =>
  /^ {0,3}```widget[ \t]*\r?\n([\s\S]*?)\r?\n {0,3}```[ \t]*$/gm;

/**
 * Also in a list or a quote, or between other marks. A page shows those as
 * widgets too, but they can't be found again to change them.
 */
const everyLooseBlock = () =>
  /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(`{3,}|~{3,})[ \t]*widget(?![^\s`])[^\n`]*(?:\r?\n[\s\S]*?(?:\r?\n[ \t>]*\1[`~]*[ \t]*$|(?![\s\S]))|(?![\s\S]))/gm;

const isLoose = (whole: string) => everyBlock().exec(whole)?.[0] !== whole;

const withoutLoose = (markdown: string) =>
  markdown.replace(everyLooseBlock(), (whole) => (isLoose(whole) ? "" : whole));

/** How a widget stands in a page's markdown. */
export const widgetBlock = (block: unknown) => {
  // Short ones on one line, others with a line for each part, to read and compare.
  const short = JSON.stringify(block);
  const body =
    short.length <= 100
      ? short
      : isObject(block) && Array.isArray(block.row)
        ? `{"row": [\n${block.row.map((one) => JSON.stringify(one)).join(",\n")}\n]}`
        : short;
  return `\`\`\`widget\n${body}\n\`\`\``;
};

const sourcesIn = (markdown: string) =>
  [...markdown.matchAll(everyBlock())].map(([, source = ""]) => source);

/** The ones on a page that can be read. */
export const widgetsIn = (markdown: string) =>
  sourcesIn(markdown).flatMap((source) => {
    const { block } = parseWidget(source);
    return block ? widgetsOf(block) : [];
  });

const filesOf = (widget: Widget) => {
  if (widget.type === "pictures")
    return widget.items.flatMap(({ file }) => file ?? []);
  return "file" in widget && widget.file ? [widget.file] : [];
};

/** The files on the page that its widgets show. */
export const widgetFilesIn = (markdown: string) => [
  ...new Set(widgetsIn(markdown).flatMap(filesOf)),
];

/**
 * What is wrong with a page's widgets, one line for each. What was on the page
 * before already is left alone, unless two have the same name.
 */
export function widgetProblems(markdown: string, before = ""): string[] {
  const old = new Set(sourcesIn(before));
  const names = new Set<string>();
  const oldLoose: string[] = before.match(everyLooseBlock()) ?? [];
  const loose = (markdown.match(everyLooseBlock()) ?? []).filter(
    (whole) => isLoose(whole) && !oldLoose.includes(whole),
  );
  if (loose.length)
    return [
      "A widget isn't written as one: put ```widget at the start of a line of its own, outside lists and quotes, and ``` under it",
    ];
  return sourcesIn(markdown).flatMap((source, index) => {
    const which = `Widget ${index + 1}`;
    const { block, problem } = parseWidget(source);
    if (!block) return old.has(source) ? [] : `${which}: ${problem}`;
    return widgetsOf(block).flatMap(({ name }) => {
      if (!name) return [];
      if (names.has(name))
        return `${which}: another one on the page is called "${name}" too`;
      names.add(name);
      return [];
    });
  });
}

const tidy = (markdown: string) => markdown.replace(/\n{3,}/g, "\n\n").trim();

export const withoutWidgets = (markdown: string) =>
  everyBlock().test(markdown)
    ? tidy(markdown.replace(everyBlock(), ""))
    : markdown;

/** With only the widgets that pass, and the rest of a row if one doesn't. */
function onlyWidgets(markdown: string, isKept: (widget: Widget) => boolean) {
  if (!everyLooseBlock().test(markdown)) return markdown;
  return tidy(
    withoutLoose(markdown).replace(everyBlock(), (whole, source: string) => {
      const { block } = parseWidget(source);
      if (!block) return "";
      const all = widgetsOf(block);
      const kept = all.filter(isKept);
      if (kept.length === all.length) return whole;
      if (!kept.length) return "";
      return widgetBlock(kept.length > 1 ? { row: kept } : kept[0]);
    }),
  );
}

/** For a copy of a page. The files stay behind on the page they are on. */
export const forCopy = (markdown: string) =>
  onlyWidgets(markdown, (widget) => !filesOf(widget).length);

/** For people without an account, who can't open files and cards. */
export const forVisitors = (markdown: string) =>
  onlyWidgets(
    markdown,
    (widget) => widget.type !== "cards" && !filesOf(widget).length,
  );

/**
 * The page with the widget of that name changed: only what is given, and null
 * takes a part out. Null if no widget on it has the name.
 */
export function withWidgetChange(
  markdown: string,
  name: string,
  change: Record<string, unknown>,
): { markdown: string; problem?: string } | null {
  const found: { problem?: string }[] = [];
  const apply = (widget: unknown) => {
    if (found.length || !isObject(widget) || widget.name !== name)
      return widget;
    found.push({});
    const merged: Record<string, unknown> = { ...widget, ...change, name };
    return Object.fromEntries(
      Object.entries(merged).filter(([, value]) => value !== null),
    );
  };
  const changed = markdown.replace(everyBlock(), (whole, source: string) => {
    if (found.length) return whole;
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch {
      return whole;
    }
    const next =
      isObject(value) && Array.isArray(value.row)
        ? { ...value, row: value.row.map(apply) }
        : apply(value);
    const [match] = found;
    if (!match) return whole;
    match.problem = readWidget(next).problem;
    return widgetBlock(next);
  });
  const [match] = found;
  return match ? { markdown: changed, ...match } : null;
}

/**
 * What someone wrote on a page, with the widgets that changed on it meanwhile.
 * Null if more than widgets changed, or they changed or removed the same one.
 */
export function withTheirWidgets(
  base: string,
  theirs: string,
  mine: string,
): string | null {
  const textOf = (markdown: string) => markdown.replace(everyBlock(), "\0");
  const old = sourcesIn(base);
  const now = sourcesIn(theirs);
  if (textOf(base) !== textOf(theirs) || old.length !== now.length) return null;
  const changed = new Map<string, string>();
  for (const [place, source] of old.entries()) {
    const next = now[place] ?? "";
    if (next === source) continue;
    const isOnlyOne = (all: string[]) =>
      all.filter((one) => one === source).length === 1;
    if (!isOnlyOne(old) || !isOnlyOne(sourcesIn(mine))) return null;
    changed.set(source, next);
  }
  return mine.replace(everyBlock(), (whole, source: string) => {
    const next = changed.get(source);
    return next === undefined ? whole : `\`\`\`widget\n${next}\n\`\`\``;
  });
}

/** Services with a player or viewer of their own, and how to get to it. */
const PLAYERS: [
  RegExp,
  (match: RegExpExecArray) => string,
  number | "video",
][] = [
  [
    /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/,
    ([, id]) => `https://www.youtube-nocookie.com/embed/${id}`,
    "video",
  ],
  [
    /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/,
    ([, id, hash]) =>
      `https://player.vimeo.com/video/${id}?dnt=1${hash ? `&h=${hash}` : ""}`,
    "video",
  ],
  [
    /^https:\/\/(?:www\.)?loom\.com\/(?:share|embed)\/(\w+)/,
    ([, id]) => `https://www.loom.com/embed/${id}`,
    "video",
  ],
  [
    /^https:\/\/open\.spotify\.com\/(?:embed\/)?(track|album|playlist|episode|show)\/(\w+)/,
    ([, kind, id]) => `https://open.spotify.com/embed/${kind}/${id}`,
    352,
  ],
  [
    /^https:\/\/(?:www\.)?figma\.com\/(design|file|proto|board|slides)\/([^?#]+)(\?[^#]*)?/,
    ([, kind, path, query]) =>
      `https://embed.figma.com/${kind}/${path}${query ? `${query}&` : "?"}embed-host=kan`,
    480,
  ],
  [
    /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation|forms)\/d\/((?:e\/)?[\w-]+)/,
    ([, kind, id]) =>
      `https://docs.google.com/${kind}/d/${id}/${kind === "presentation" ? "embed" : kind === "forms" ? "viewform?embedded=true" : "preview"}`,
    520,
  ],
  [
    /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/,
    ([, id]) => `https://drive.google.com/file/d/${id}/preview`,
    480,
  ],
];

/** Where to find what an address shows, made to be put in another page. */
export function embedOf(url: string): {
  src: string;
  height: number | "video";
} {
  for (const [pattern, toSrc, size] of PLAYERS) {
    const match = pattern.exec(url);
    if (match) return { src: toSrc(match), height: size };
  }
  return { src: url, height: 480 };
}
