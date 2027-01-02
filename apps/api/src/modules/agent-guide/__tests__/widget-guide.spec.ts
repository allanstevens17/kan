import { describe, expect, it } from "vitest";

import { parseWidget, widgetTypes } from "@kan/shared/widgets";

import { WIDGET_GUIDES, writeWidgetGuide } from "../widget-guide.js";

describe("the guide to widgets", () => {
  it.each(widgetTypes)("has an example of %s that works", (type) => {
    const { example } = WIDGET_GUIDES[type];
    expect(example.type).toBe(type);
    expect(parseWidget(JSON.stringify(example)).problem).toBeUndefined();
  });

  it("only shows blocks that work", () => {
    const blocks = [
      ...writeWidgetGuide("all").matchAll(/```widget\n([^]*?)\n```/g),
    ];
    expect(blocks).toHaveLength(widgetTypes.length + 2);
    for (const [, source = ""] of blocks)
      expect(parseWidget(source).problem).toBeUndefined();
  });

  it("names every type", () => {
    const text = writeWidgetGuide();
    for (const type of widgetTypes) expect(text).toContain(`- **${type}**`);
  });
});
