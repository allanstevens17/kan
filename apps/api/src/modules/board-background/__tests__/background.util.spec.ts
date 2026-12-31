import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as backgroundImageRepo from "@kan/db/repository/boardBackgroundImage.repo";
import { starterPhotos } from "@kan/shared/constants";

import {
  toBackgroundResponse,
  toStoredBackground,
} from "../background.util.js";
import { boardBackgroundInputSchema } from "../dto/board-background.dto.js";

const raw = "https://images.unsplash.com/photo-9?ixid=z";
const unsplashPhoto = {
  id: "found123",
  urls: { raw },
  user: { name: "Ann", username: "ann" },
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("UNSPLASH_ACCESS_KEY", "");
  vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "files");
  vi.stubEnv("S3_ENDPOINT", "https://s3.example.test");
  vi.stubEnv("S3_ACCESS_KEY_ID", "id");
  vi.stubEnv("S3_SECRET_ACCESS_KEY", "secret");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("toStoredBackground", () => {
  it("keeps gradients, colours and null as they are", async () => {
    const gradient = { type: "gradient", key: "ocean" } as const;
    expect(await toStoredBackground(gradient, 1)).toEqual(gradient);
    expect(await toStoredBackground(null, 1)).toBeNull();
  });

  it("fills in a starter photo without calling Unsplash", async () => {
    const starter = starterPhotos[0]!;
    expect(
      await toStoredBackground({ type: "photo", photoId: starter.photoId }, 1),
    ).toEqual({ type: "photo", ...starter });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an unknown photo when there is no key", async () => {
    await expect(
      toStoredBackground({ type: "photo", photoId: "found123" }, 1),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("looks a photo up on Unsplash and reports its use", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "key");
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json(unsplashPhoto)),
    );
    expect(
      await toStoredBackground({ type: "photo", photoId: "found123" }, 1),
    ).toEqual({
      type: "photo",
      photoId: "found123",
      url: raw,
      authorName: "Ann",
      authorUsername: "ann",
    });
    expect(fetchMock.mock.calls.map(([url]) => url as string)).toEqual([
      "https://api.unsplash.com/photos/found123",
      "https://api.unsplash.com/photos/found123/download",
    ]);
  });

  it("refuses a photo that isn't served from Unsplash's image host", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "key");
    fetchMock.mockResolvedValue(
      Response.json({ ...unsplashPhoto, urls: { raw: "https://evil.test/a" } }),
    );
    await expect(
      toStoredBackground({ type: "photo", photoId: "found123" }, 1),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("only takes uploads from the board's own workspace", async () => {
    const find = vi
      .spyOn(backgroundImageRepo, "getByPublicId")
      .mockResolvedValue(undefined);
    await expect(
      toStoredBackground({ type: "upload", imagePublicId: "img123456789" }, 7),
    ).rejects.toMatchObject({ status: 400 });
    expect(find).toHaveBeenCalledWith(expect.anything(), {
      publicId: "img123456789",
      workspaceId: 7,
    });
  });
});

describe("toBackgroundResponse", () => {
  const upload = {
    type: "upload" as const,
    imagePublicId: "img123456789",
    s3Key: "ws/backgrounds/a.jpg",
  };

  it("swaps the storage key for a signed address", async () => {
    const result = await toBackgroundResponse(upload);
    expect(result).not.toHaveProperty("s3Key");
    expect(result).toMatchObject({
      url: expect.stringContaining("X-Amz-Signature=") as string,
    });
  });

  it("gives the same address for hours, so the browser keeps its copy", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T00:05:00Z"));
    const first = await toBackgroundResponse(upload);
    vi.setSystemTime(new Date("2027-01-01T05:55:00Z"));
    expect(await toBackgroundResponse(upload)).toEqual(first);
    vi.setSystemTime(new Date("2027-01-01T06:05:00Z"));
    expect(await toBackgroundResponse(upload)).not.toEqual(first);
  });
});

describe("boardBackgroundInputSchema", () => {
  it("refuses unknown keys and addresses passed off as photo IDs", () => {
    for (const input of [
      { type: "gradient", key: "nope" },
      { type: "photo", photoId: "../users/me" },
      { type: "photo", photoId: "https://evil.test" },
      { type: "url", url: "https://evil.test" },
    ])
      expect(boardBackgroundInputSchema.safeParse(input).success).toBe(false);
  });
});
