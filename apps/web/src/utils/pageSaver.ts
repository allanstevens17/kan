// Fork addition: saves a page while someone writes on it. It lives outside
// React, so text still on its way is safe when another tab of the board opens.

import { withTheirWidgets } from "@kan/shared/widgets";

export interface SavedPage {
  content: string;
  version: { publicId: string; savedAt: string } | null;
}

export type SaveStatus =
  | "saved"
  | "unsaved"
  | "saving"
  // Trying again by itself.
  | "failed"
  // Refused, so trying again won't help.
  | "refused"
  // Someone else changed the page in the meantime.
  | "conflict";

export interface PageSaverState {
  /** What the page says here, saved or not. */
  text: string;
  status: SaveStatus;
}

interface Requests {
  save: (input: {
    content: string;
    basedOn: string | null;
    keepPrevious?: boolean;
  }) => Promise<SavedPage>;
  load: () => Promise<SavedPage>;
  restore: (versionPublicId: string) => Promise<SavedPage>;
}

export const SAVE_DELAY_MS = 1_500;
// While someone keeps on typing.
export const MAX_SAVE_DELAY_MS = 10_000;
export const RETRY_MS = 5_000;

const statusOf = (error: unknown) =>
  (error as { status?: number } | null)?.status;
const isConflict = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === "page_changed";

export function createPageSaver(page: SavedPage, requests: Requests) {
  let saved = page;
  let state: PageSaverState = { text: page.content, status: "saved" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstChange = 0;
  let running: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const set = (next: Partial<PageSaverState>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  };
  const isDirty = () => state.status !== "saved";

  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };

  /** Goes on writing on theirs, if only widgets that nobody touched here changed. */
  const takeWidgets = (theirs: SavedPage) => {
    const text = withTheirWidgets(saved.content, theirs.content, state.text);
    if (text === null) return false;
    saved = theirs;
    firstChange = Date.now();
    set({ text, status: "unsaved" });
    wait(SAVE_DELAY_MS);
    return true;
  };

  const run = async (keepPrevious?: boolean) => {
    const content = state.text;
    set({ status: "saving" });
    try {
      saved = await requests.save({
        content,
        basedOn: saved.version?.publicId ?? null,
        keepPrevious,
      });
      if (state.text === content) set({ status: "saved" });
      else {
        firstChange = Date.now();
        set({ status: "unsaved" });
        wait(SAVE_DELAY_MS);
      }
    } catch (error) {
      if (isConflict(error)) {
        const theirs = await requests.load().catch(() => null);
        if (!theirs || !takeWidgets(theirs)) set({ status: "conflict" });
        return;
      }
      const status = statusOf(error);
      if (status && status >= 400 && status < 500 && status !== 429)
        return set({ status: "refused" });
      set({ status: "failed" });
      wait(RETRY_MS);
    }
  };

  /** Saves now what isn't saved yet. */
  async function flush(keepPrevious?: boolean): Promise<void> {
    clearTimeout(timer);
    if (running) {
      await running;
      return flush(keepPrevious);
    }
    if (state.status !== "unsaved" && state.status !== "failed") return;
    running = run(keepPrevious);
    await running.finally(() => (running = undefined));
  }

  return {
    getState: () => state,
    isDirty,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    change: (text: string) => {
      if (text === state.text) return;
      const { status } = state;
      // These go on by themselves, or wait for the person.
      if (status === "saving" || status === "conflict") return set({ text });
      if (status !== "unsaved") firstChange = Date.now();
      set({ text, status: "unsaved" });
      wait(
        Math.max(
          0,
          Math.min(SAVE_DELAY_MS, firstChange + MAX_SAVE_DELAY_MS - Date.now()),
        ),
      );
    },

    flush: () => flush(),

    /** The page as the server has it now, such as after a live update. */
    receive: (next: SavedPage) => {
      if (next.version?.publicId === saved.version?.publicId) return;
      // Asked for before the last save came back.
      if (
        !next.version ||
        (saved.version && next.version.savedAt < saved.version.savedAt)
      )
        return;
      // The save on its way finds out by itself.
      if (running) return;
      if (isDirty() && next.content !== state.text) {
        clearTimeout(timer);
        if (state.status === "conflict" || !takeWidgets(next))
          set({ status: "conflict" });
        return;
      }
      clearTimeout(timer);
      saved = next;
      set({ text: next.content, status: "saved" });
    },

    /** Puts an older version back on the page, after saving this one. */
    restore: async (versionPublicId: string) => {
      await flush();
      if (isDirty()) throw new Error("The page isn't saved");
      saved = await requests.restore(versionPublicId);
      set({ text: saved.content, status: "saved" });
    },

    /** Puts one of the two on the page. The other stays in its history. */
    resolve: async (keep: "mine" | "theirs") => {
      if (state.status !== "conflict") return;
      const theirs = await requests.load();
      saved = theirs;
      set({ status: "unsaved" });
      await flush(true);
      // Changed yet again, or not saved: nothing to go back to.
      if (keep === "mine" || isDirty() || !theirs.version) return;
      saved = await requests.restore(theirs.version.publicId);
      set({ text: saved.content, status: "saved" });
    },
  };
}

export type PageSaver = ReturnType<typeof createPageSaver>;
