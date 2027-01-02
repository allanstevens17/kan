import { describe, expect, it } from "vitest";

import { frameDocument } from "./htmlFrame";

const make = (more: Partial<Parameters<typeof frameDocument>[0]>) =>
  frameDocument({
    html: "<p>Hi</p>",
    data: undefined,
    theme: "dark",
    isMockup: false,
    sendsHeight: true,
    ...more,
  });

describe("the page in a widget's frame", () => {
  it("can't be broken out of by its data", () => {
    const page = make({ data: { a: "</script><script>alert(1)</script>" } });
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).toContain("\\u003c/script>");
  });

  it("gets Kan's look, unless it is a mockup", () => {
    expect(make({})).toContain("--series-1");
    expect(make({ isMockup: true })).not.toContain("--series-1");
  });

  it.each([
    "<!doctype html><html><head><title>A</title></head><body></body></html>",
    "<!doctype html><html lang='en'><body></body></html>",
    "<!doctype html><title>A</title>",
    "<html><script>let a</script><header>A</header></html>",
  ])("keeps a whole page whole, with the data first: %s", (html) => {
    const page = make({ html, data: 1 });
    expect(page.slice(0, 6)).toBe(html.slice(0, 6));
    expect(page.match(/<!doctype html/gi) ?? []).toHaveLength(
      html.startsWith("<!") ? 1 : 0,
    );
    const code = page.indexOf("let a");
    if (code > 0) expect(page.indexOf("window.kan")).toBeLessThan(code);
    const title = page.indexOf("<title>");
    if (title > 0) expect(page.indexOf("window.kan")).toBeLessThan(title);
  });
});
