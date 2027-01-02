/**
 * Fork addition. What goes in the frame of a widget an agent wrote itself. The
 * frame has no origin of its own (see FrameWidgets), so nothing in it can read
 * Kan or act as whoever looks at it.
 */
export type FrameTheme = "light" | "dark";

const series = {
  light: [
    "#257de0",
    "#f47230",
    "#00b894",
    "#f2a600",
    "#ee7fac",
    "#008a17",
    "#6a4ce2",
    "#ec4647",
  ],
  dark: [
    "#338ced",
    "#e76624",
    "#00a888",
    "#d28e05",
    "#e24d8b",
    "#0aac23",
    "#9887ef",
    "#eb6263",
  ],
};

const COLORS: Record<FrameTheme, Record<string, string>> = {
  light: {
    text: "#171717",
    muted: "#707070",
    line: "#e8e8e8",
    surface: "#f3f3f3",
    background: "#fcfcfc",
    accent: "#4f46e5",
    good: "#15803d",
    warning: "#b45309",
    bad: "#b91c1c",
  },
  dark: {
    text: "#f7f8f8",
    muted: "#8f939b",
    line: "#27282b",
    surface: "#1a1b1d",
    background: "#141416",
    accent: "#818cf8",
    good: "#4ade80",
    warning: "#fbbf24",
    bad: "#f87171",
  },
};

const variables = (theme: FrameTheme) =>
  [
    `color-scheme:${theme}`,
    ...Object.entries(COLORS[theme]).map(
      ([name, color]) => `--${name}:${color}`,
    ),
    ...series[theme].map((color, place) => `--series-${place + 1}:${color}`),
  ].join(";");

const VARIABLES = `:root{--radius:8px;--font:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;${variables("light")}}:root[data-theme="dark"]{${variables("dark")}}`;

const BASE = `*{box-sizing:border-box}html{background:transparent}body{margin:0;padding:2px;color:var(--text);font:14px/1.55 var(--font)}a{color:var(--accent)}h1,h2,h3{line-height:1.3;margin:0 0 .5em}h1{font-size:20px}h2{font-size:17px}h3{font-size:15px}p{margin:0 0 .75em}img,video,canvas,svg{max-width:100%}button,input,select,textarea{font:inherit;color:inherit}input:not([type=range],[type=checkbox],[type=radio],[type=color]),select,textarea{background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px 10px}input[type=range],input[type=checkbox],input[type=radio]{accent-color:var(--accent)}button{cursor:pointer;background:var(--text);color:var(--background);border:0;border-radius:6px;padding:7px 14px;font-weight:500}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:7px 10px 7px 0;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:500}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;

/** Safe inside a script tag, whatever text is in it. */
const inScript = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

// A page made to fill the window would otherwise grow with it, without end.
const OWN_HEIGHT = `<style>html,body{min-height:0!important;height:auto!important}</style>`;

/** Tells Kan how high it is and what went wrong in it, and hears about light and dark. */
const script = (data: unknown, theme: FrameTheme, sendsHeight: boolean) =>
  `<script>(()=>{const fail=m=>parent.postMessage({kanError:String(m)},"*");addEventListener("error",e=>{if(e.message)fail(e.message)});addEventListener("unhandledrejection",e=>fail(e.reason&&e.reason.message||e.reason));const root=document.documentElement;window.kan={data:${inScript(data ?? null)},theme:${inScript(theme)}};root.dataset.theme=kan.theme;addEventListener("message",e=>{if(e.source!==parent||!e.data||!e.data.kanTheme)return;kan.theme=root.dataset.theme=e.data.kanTheme;dispatchEvent(new Event("kan:theme"))});${
    sendsHeight
      ? `addEventListener("DOMContentLoaded",()=>{let last,by,times=0,at=0;const send=()=>{const height=Math.ceil(Math.max(document.body.getBoundingClientRect().bottom+parseFloat(getComputedStyle(document.body).marginBottom),0));if(height===last)return;const now=Date.now();times=now-at<300&&height-last===by?times+1:0;by=height-last;at=now;if(times<5)parent.postMessage({kanHeight:last=height},"*")};new ResizeObserver(send).observe(document.body);addEventListener("load",send);send()});`
      : ""
  }})()</script>`;

const isWholePage = (html: string) => /<!doctype html|<html[\s>]/i.test(html);

export function frameDocument({
  html,
  data,
  theme,
  isMockup,
  sendsHeight,
}: {
  html: string;
  data: unknown;
  theme: FrameTheme;
  /** With a look of its own, not Kan's. */
  isMockup: boolean;
  sendsHeight: boolean;
}) {
  const head = [
    '<base target="_blank">',
    !isMockup && `<style>${VARIABLES}</style>`,
    sendsHeight && OWN_HEIGHT,
    script(data, theme, sendsHeight),
  ]
    .filter(Boolean)
    .join("");
  if (!isWholePage(html))
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}${isMockup ? "" : `<style>${BASE}</style>`}</head><body>${html}</body></html>`;
  // First in the head, so that the page's own code finds it there.
  const opening =
    /<head(?=[\s>])[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html);
  const at = opening
    ? opening.index + opening[0].length
    : (/<!doctype html[^>]*>/i.exec(html)?.[0].length ?? 0);
  return html.slice(0, at) + head + html.slice(at);
}
