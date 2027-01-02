import type { Widget, WidgetType } from "@kan/shared/widgets";
import { widgetBlock, widgetTypes } from "@kan/shared/widgets";

interface TypeGuide {
  /** One line: what it is for. */
  use: string;
  parts: string;
  example: Widget;
}

/** Each example is checked by a test, so it always works as it stands here. */
export const WIDGET_GUIDES: Record<WidgetType, TypeGuide> = {
  numbers: {
    use: "1 to 8 figures, each with its change, goal and a small trend line",
    parts: `- \`items\`: each has \`label\` and \`value\`, a number or short text such as "3 h 12 m".
- \`unit\`: "$", "€" and "£" go in front, the rest behind: "%", "h".
- \`change\`: against the period in \`versus\`, in percent. For another unit,
  \`changeUnit\`, such as "pts".
- \`better\`: "up", "down" or "neither". It decides whether a change is shown as
  good or bad, so set it where down is good, such as costs or waiting times.
- \`trend\`: 2 to 90 numbers, oldest first. \`goal\`: a number, shown as a bar.
- \`note\`: a few words under it.`,
    example: {
      type: "numbers",
      name: "week",
      items: [
        {
          label: "Happy customers",
          value: 91,
          unit: "%",
          change: 3,
          changeUnit: "pts",
          versus: "last week",
          goal: 90,
        },
        {
          label: "First reply",
          value: "2 h 10 m",
          change: -18,
          versus: "last week",
          better: "down",
          trend: [3.1, 2.9, 3, 2.6, 2.4, 2.3, 2.2],
        },
      ],
    },
  },
  chart: {
    use: "a line, area, bar or donut chart, with its numbers as a table too",
    parts: `- \`kind\`: "line" for how something moves over time, "bar" to compare, "area" with
  \`stacked\` for what a total is made of over time, "donut" for the parts of one
  whole, 5 or fewer if you can.
- \`labels\`: one for each point. Dates as 2027-01-31 or 2027-01 are written out
  for the reader.
- \`series\`: up to 8, each with \`label\` and \`values\`, one for each label. null is
  a gap. Keep a series in the same place each time, so it keeps its color.
- \`unit\`, \`goal\` (\`value\` and \`label\`), \`stacked\`, \`horizontal\` (bars with long
  names), \`height\` in pixels.
- There is one scale. For two things of a different size, make two charts.
- Say what it shows in \`title\`, and what to take from it in \`note\`.`,
    example: {
      type: "chart",
      name: "messages",
      title: "Messages by day",
      note: "Monday is the busiest day, three weeks in a row",
      kind: "bar",
      stacked: true,
      labels: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      series: [
        { label: "Email", values: [42, 31, 28, 30, 26] },
        { label: "Chat", values: [18, 16, 21, 15, 12] },
      ],
    },
  },
  list: {
    use: "rows with a value or a tag: top products, who owes what, what you are doing now",
    parts: `- \`items\`: each has \`title\`, and may have \`note\`, \`value\` with \`unit\`, \`url\` and
  \`tag\`: \`text\` with a \`tone\`, "neutral", "good", "warning" or "bad".
- For text in columns, a markdown table is better.`,
    example: {
      type: "list",
      name: "status",
      title: "What I'm working on",
      items: [
        {
          title: "Sorting last week's messages",
          note: "312 of 480 done",
          tag: { text: "Now", tone: "good" },
        },
        {
          title: "Refund rules",
          note: "Waiting for the answer above",
          tag: { text: "Stuck", tone: "warning" },
        },
      ],
    },
  },
  callout: {
    use: "the one thing to read first, or a warning",
    parts: `- \`text\`: short. **Bold**, *italic*, \`code\` and [links](https://example.com) work.
- \`tone\`: "neutral", "good", "warning" or "bad".
- One on a page is strong. Three are noise.`,
    example: {
      type: "callout",
      tone: "warning",
      title: "Shipping complaints doubled",
      text: "**38 of 52** are about one carrier. I suggest to switch it off for now.",
    },
  },
  cards: {
    use: "cards from a board, counted by Kan itself, so always up to date",
    parts: `- \`board\`: its ID. \`show\`: "list", "count" or "bars" (how many in each list, or for
  each label with \`"by": "label"\`).
- \`which\`: "open", "done", "late" or "all". Without it, "open".
- \`lists\` and \`labels\`: names, to show only those. \`limit\`: for a list, 10 without it.
- Never copy cards into a page by hand. This shows them as they are.
- People see it only if they may open that board.`,
    example: {
      type: "cards",
      title: "Late right now",
      board: "abcdefghijkl",
      show: "list",
      which: "late",
      limit: 5,
    },
  },
  pictures: {
    use: "one or more pictures, or a before and after with a slider",
    parts: `- \`items\`: each has \`file\`, the ID of a file on the page, or \`url\`. \`caption\`, and
  \`alt\` for people who can't see it.
- \`"show": "compare"\`: two pictures of the same size, before first.
- To let someone choose between pictures, ask a question with a picture on each
  option instead.`,
    example: {
      type: "pictures",
      items: [
        {
          url: "https://example.com/front.jpg",
          caption: "The new front",
          alt: "A shop with a green door",
        },
      ],
    },
  },
  video: {
    use: "a video you made or one that is online",
    parts: `- \`file\`: an mp4, mov or webm on the page, 50 MB at most. Or \`url\`: YouTube, Vimeo,
  Loom, or a video file.`,
    example: {
      type: "video",
      title: "First cut",
      url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    },
  },
  audio: {
    use: "a recording, a voice or music",
    parts: `- \`file\`: an mp3, m4a or wav on the page. Or \`url\`: an audio file or Spotify.`,
    example: {
      type: "audio",
      title: "Radio spot, 20 seconds",
      url: "https://example.com/spot.mp3",
    },
  },
  embed: {
    use: "another site inside the page: a map, a Google Sheet, a Figma design",
    parts: `- \`url\`: https only. Links to YouTube, Vimeo, Loom, Spotify, Figma and Google
  Docs, Sheets, Slides and Drive are turned into their viewer.
- \`height\` in pixels.
- Many sites refuse to be shown inside another one. Look at the page after, and
  give a link if it stays empty.`,
    example: {
      type: "embed",
      title: "Where we deliver",
      url: "https://www.openstreetmap.org/export/embed.html?bbox=-74.05,40.68,-73.9,40.78",
      height: 360,
    },
  },
  html: {
    use: "anything else: a page you write yourself, such as a calculator, a map or a website mockup",
    parts: `- \`file\`: an .html file on the page (\`kan page-upload\`). Or \`html\`: for something
  short, in the widget itself.
- \`data\`: any JSON. Your code finds it in \`kan.data\`. Keep numbers here and not in
  the code, so a refresh changes only the data.
- It may load scripts, fonts, pictures and live data from the internet. It runs
  closed off: it can't see Kan, its cards, cookies or storage, and nobody is
  signed in there. So put no key or password in it: everyone who opens the page
  can read its code.
- It is as high as its content. Set \`height\` for something that fills its frame.
- If its code fails, the page says so under it. A usual reason: names such as
  \`top\`, \`name\` and \`status\` are taken, so put your code inside \`{ }\`.
- To look like Kan, in light and dark, use these in your CSS: --text, --muted,
  --line, --surface, --background, --accent, --good, --warning, --bad,
  --series-1 to --series-8, --radius and --font. Text, links, buttons, inputs
  and tables are styled already. \`kan.theme\` is "light" or "dark", and a
  "kan:theme" event on window says when it changes.
- For a website mockup, set \`"frame": "browser"\` or \`"phone"\` with \`address\`, and
  write a whole HTML page with its own style. Kan's style stays out of it then.
- First see if another widget does it. Those look right on every screen.`,
    example: {
      type: "html",
      name: "price",
      title: "What should it cost?",
      data: { cost: 4.2 },
      html: '<label>Margin <input id="m" type="range" min="10" max="80" value="60"></label> <strong id="p"></strong><script>const show = () => { p.textContent = "$" + (kan.data.cost / (1 - m.value / 100)).toFixed(2) }; m.oninput = show; show()</script>',
    },
  },
};

const typeSection = (type: WidgetType) => {
  const { use, parts, example } = WIDGET_GUIDES[type];
  return `## ${type}

For ${use}.

${parts}

${widgetBlock(example)}`;
};

const overview = `# Widgets on a page

A page can hold more than text: figures, charts, lists, pictures, video, other
sites, and small pages you write yourself. Use them when something is clearer
seen than read. A widget is a block in the page's text with JSON in it:

${widgetBlock({ type: "callout", tone: "good", text: "All orders are out." })}

You put it there by saving the page, so one save can make a whole dashboard. Kan
checks every widget and says what is wrong before anything is saved.

## The types

${widgetTypes.map((type) => `- **${type}**: ${WIDGET_GUIDES[type].use}.`).join("\n")}

Before you use one, read its part: \`kan widgets TYPE\`, or the
\`get_widget_guide\` tool with that type.

Each one may also have:

- \`title\` and \`note\`: what it shows, and what to take from it.
- \`name\`: lowercase letters, digits and dashes. With a name you can change that
  one widget later without sending the page again.
- \`span\`: in a row, 1 to 3, how wide it is next to the others.

Two to four side by side, where there is room. On a phone they go under each
other:

${widgetBlock({
  row: [
    { type: "callout", text: "One", span: 2 },
    { type: "callout", text: "Two" },
  ],
})}

## How a good page is made

- Start with the answer: a sentence or a callout that says what matters today.
  Then the figures, then a chart or two, then the details.
- Text and headings go between the widgets, as on any page. Say in words what a
  chart means. A page of charts without a word is work for the reader.
- Few and right beats many. Most dashboards need one row of figures, two charts
  and one list.
- Only real numbers. Say where they come from and up to when. If something is
  missing, say so and leave it out. Never fill a gap with a guess.
- A page with charts side by side reads better wide, and one that is mostly text
  narrow: \`isNarrow\` on the page (\`kan spec updateBoardTab\`).
- Look at the page as people see it, if you can open a browser.

## Files

Pictures, videos, sound and HTML files go on the page first: \`kan page-upload
PAGE_ID FILE\` gives the ID for \`file\`. Files that are shown are folded away in
the page's list of files. To replace one, upload the new one, save the page with
its ID, and leave the old one, so earlier versions of the page still show it.

## Change one widget

\`kan set-widget PAGE_ID NAME JSON\`, or the \`change_widget\` tool, changes the parts
you give and leaves the rest of the page alone, also if someone is writing on it
right then. For new numbers, send the new \`items\`, \`series\` or \`data\`.

## Keep a page up to date

When you are asked for something that stays current, such as a dashboard or a
report every Friday:

1. Make the page and give the widgets that change a \`name\`.
2. Tell Kan how often: \`kan keep PAGE_ID --every week --day friday --at 15:00
   --job "What to do, and where the numbers come from"\`, with \`--until\` a date if
   it is for a while. The tool is \`keep_page\`. People see it under the page's
   name, and when it is late.
3. Kan can't wake you. Set up the schedule where you run, for the same times,
   with the task to run \`kan start\` and do what is due. If you can't, say so.
4. When it is due, \`kan start\` and \`kan mine\` say so, with the job. Do it and save.
   Any change you save on the page counts as done. If nothing changed,
   \`kan keep PAGE_ID --done\`.
5. If you can't get the numbers, don't save old ones as new. Say on the page what
   is missing, or ask.
6. Once it is no longer needed, \`kan keep PAGE_ID --stop\`.

## Made for

- **A dashboard**: one callout with what changed, \`numbers\`, two charts in a row, a
  \`list\` with what needs someone. Refresh with \`change_widget\`.
- **A report every week**: one page that always has the newest. Put the week in
  the text. Earlier weeks are in the page's history, or make a page for each one
  under it if people look back often.
- **A choice between designs**: upload the pictures, then \`kan ask\` with a picture
  on each option ("image" is the ID of the file). People see them side by side.
- **A website to look at before it is built**: an \`html\` widget with a \`frame\`.
- **Something you made**: \`video\`, \`audio\` or \`pictures\`, with a question under it if
  you need a yes.`;

export const writeWidgetGuide = (type?: WidgetType | "all") =>
  (type === undefined
    ? overview
    : type === "all"
      ? [overview, ...widgetTypes.map(typeSection)].join("\n\n")
      : typeSection(type)) + "\n";
