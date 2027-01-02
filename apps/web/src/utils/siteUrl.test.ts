import { afterEach, describe, expect, it, vi } from "vitest";

import { ownPath } from "./ownLinks";
import { ownAddresses } from "./siteUrl";

const publicEnv = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock("@kan/shared/env", () => ({ env: (key: string) => publicEnv[key] }));

const link = "https://second.example.com/pages/page12345678";

describe("ownAddresses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete publicEnv.NEXT_PUBLIC_OTHER_ADDRESSES;
  });

  it("opens a link to another address of the site from the main one", () => {
    vi.stubGlobal("window", {
      location: { origin: "https://kan.example.com" },
    });
    publicEnv.NEXT_PUBLIC_BASE_URL = "https://kan.example.com";

    expect(ownPath(link, ownAddresses())).toBeNull();

    publicEnv.NEXT_PUBLIC_OTHER_ADDRESSES =
      "https://third.example.com, https://second.example.com";

    expect(ownPath(link, ownAddresses())).toBe("/pages/page12345678");
  });
});
