import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedPage } from "./pageSaver";
import {
  createPageSaver,
  MAX_SAVE_DELAY_MS,
  RETRY_MS,
  SAVE_DELAY_MS,
} from "./pageSaver";

// A page on a server that refuses text written from an older version.
function server(content = "One") {
  const history = [content];
  const page = (): SavedPage => ({
    content: history.at(-1) ?? "",
    version: {
      publicId: `v${history.length}`,
      savedAt: new Date(history.length * 1000).toISOString(),
    },
  });
  return {
    history,
    page,
    fail: undefined as Error | undefined,
    write(text: string) {
      history.push(text);
    },
    save: vi.fn(),
    load: () => Promise.resolve(page()),
    restore(id: string) {
      history.push(history[Number(id.slice(1)) - 1] ?? "");
      return Promise.resolve(page());
    },
  };
}

let remote: ReturnType<typeof server>;
const start = () => createPageSaver(remote.page(), remote);

beforeEach(() => {
  vi.useFakeTimers();
  remote = server();
  remote.save.mockImplementation(
    async ({ content, basedOn }: { content: string; basedOn: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (remote.fail) throw remote.fail;
      if (basedOn !== remote.page().version?.publicId)
        throw Object.assign(new Error(), { status: 409, code: "page_changed" });
      remote.write(content);
      return remote.page();
    },
  );
});
afterEach(() => vi.useRealTimers());

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("saving a page while it is written", () => {
  it("saves once the writing stops, and never without a change", async () => {
    const saver = start();
    saver.change("One");
    await pass(60_000);
    expect(remote.save).not.toHaveBeenCalled();

    saver.change("One t");
    await pass(SAVE_DELAY_MS - 10);
    saver.change("One two");
    expect(saver.getState().status).toBe("unsaved");
    await pass(SAVE_DELAY_MS + 100);
    expect(remote.history).toEqual(["One", "One two"]);
    expect(saver.getState()).toEqual({ text: "One two", status: "saved" });
  });

  it("saves now and then while someone keeps on typing", async () => {
    const saver = start();
    for (let i = 0; i < 24; i++) {
      saver.change(`One ${i}`);
      await pass(500);
    }
    expect(12_000).toBeGreaterThan(MAX_SAVE_DELAY_MS);
    expect(remote.save).toHaveBeenCalledTimes(1);
  });

  it("saves what was typed during a save after it", async () => {
    const saver = start();
    saver.change("Two");
    await pass(SAVE_DELAY_MS + 50);
    saver.change("Two three");
    await pass(SAVE_DELAY_MS + 300);
    expect(remote.history).toEqual(["One", "Two", "Two three"]);
    expect(saver.isDirty()).toBe(false);
  });

  it("tries again without a connection, but not when refused", async () => {
    const saver = start();
    remote.fail = new TypeError("Failed to fetch");
    saver.change("Two");
    await pass(SAVE_DELAY_MS + 100);
    expect(saver.getState().status).toBe("failed");
    remote.fail = undefined;
    await pass(RETRY_MS + 100);
    expect(remote.history.at(-1)).toBe("Two");

    remote.fail = Object.assign(new Error(), { status: 403 });
    saver.change("Three");
    await pass(SAVE_DELAY_MS + 100);
    expect(saver.getState()).toEqual({ text: "Three", status: "refused" });
    remote.save.mockClear();
    await pass(60_000);
    expect(remote.save).not.toHaveBeenCalled();
  });
});

describe("someone else's change", () => {
  it("shows right away when nothing is being written here", () => {
    const saver = start();
    remote.write("Theirs");
    saver.receive(remote.page());
    expect(saver.getState()).toEqual({ text: "Theirs", status: "saved" });
  });

  it("doesn't bring back an answer from before the last save", async () => {
    const saver = start();
    const old = remote.page();
    saver.change("Two");
    await pass(SAVE_DELAY_MS + 100);
    saver.receive(old);
    expect(saver.getState().text).toBe("Two");
  });

  it.each([true, false])(
    "goes on by itself when an agent only changed a widget (live: %s)",
    async (live) => {
      const widget = (value: number) =>
        `\`\`\`widget\n{"type":"callout","text":"${value}"}\n\`\`\``;
      remote = Object.assign(server(`A\n\n${widget(1)}`), {
        save: remote.save,
      });
      const saver = start();
      saver.change(`A and B\n\n${widget(1)}`);
      remote.write(`A\n\n${widget(2)}`);
      if (live) saver.receive(remote.page());
      await pass(2 * SAVE_DELAY_MS + 300);
      const both = `A and B\n\n${widget(2)}`;
      expect(saver.getState()).toEqual({ text: both, status: "saved" });
      expect(remote.history.at(-1)).toBe(both);
    },
  );

  const inConflict = async (live: boolean) => {
    const saver = start();
    saver.change("Mine");
    remote.write("Theirs");
    if (live) saver.receive(remote.page());
    await pass(SAVE_DELAY_MS + 100);
    expect(saver.getState()).toEqual({ text: "Mine", status: "conflict" });
    expect(remote.history).toEqual(["One", "Theirs"]);
    return saver;
  };

  it.each([true, false])(
    "asks instead of writing over it (live: %s)",
    async (live) => {
      const saver = await inConflict(live);
      saver.change("Mine and more");
      await pass(60_000);
      expect(remote.history).toEqual(["One", "Theirs"]);

      void saver.resolve("mine");
      await pass(200);
      expect(remote.history).toEqual(["One", "Theirs", "Mine and more"]);
      expect(remote.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ keepPrevious: true }),
      );
      expect(saver.getState().status).toBe("saved");
    },
  );

  it("leaves mine in the history when theirs is chosen", async () => {
    const saver = await inConflict(true);
    void saver.resolve("theirs");
    await pass(200);
    expect(remote.history).toEqual(["One", "Theirs", "Mine", "Theirs"]);
    expect(saver.getState()).toEqual({ text: "Theirs", status: "saved" });
  });
});
