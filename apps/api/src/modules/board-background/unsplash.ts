// Fork addition: the small part of the Unsplash API that board backgrounds use.
// The key stays on the server. Unsplash asks three things of an app: load
// photos from its own image server, credit the photographer, and report when a
// photo is used (https://unsplash.com/documentation, read 2026-12-31).
import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";

import type { BoardPhoto } from "@kan/shared/constants";
import { createLogger } from "@kan/logger";

const log = createLogger("unsplash");

const API = "https://api.unsplash.com";
const IMAGE_HOST = "images.unsplash.com";
const PER_PAGE = 24;
const TIMEOUT_MS = 8000;

// A free key allows 50 requests an hour, so repeat searches are remembered.
const CACHE_MS = 60 * 60 * 1000;
const CACHE_MAX = 200;
const searches = new Map<
  string,
  { at: number; value: { results: BoardPhoto[]; hasMore: boolean } }
>();

const photoSchema = z.object({
  id: z.string(),
  urls: z.object({ raw: z.url() }),
  user: z.object({ name: z.string(), username: z.string() }),
});

const getKey = () => process.env.UNSPLASH_ACCESS_KEY?.trim() ?? "";

export const isUnsplashEnabled = () => getKey() !== "";

const toPhoto = (value: unknown): BoardPhoto | null => {
  const parsed = photoSchema.safeParse(value);
  // Unsplash+ photos are served from another host and aren't free to use.
  if (!parsed.success || new URL(parsed.data.urls.raw).host !== IMAGE_HOST)
    return null;
  const { id, urls, user } = parsed.data;
  return {
    photoId: id,
    url: urls.raw,
    authorName: user.name,
    authorUsername: user.username,
  };
};

async function request(path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: {
        Authorization: `Client-ID ${getKey()}`,
        "Accept-Version": "v1",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    log.error({ err: error }, "Unsplash request failed");
    throw new BadGatewayException("Unsplash could not be reached");
  }

  if (response.ok) return response.json();
  if (response.status === 404) throw new NotFoundException("Photo not found");
  // Unsplash answers 403 when the hourly allowance is used up.
  if (
    response.status === 429 ||
    response.headers.get("x-ratelimit-remaining") === "0"
  )
    throw new HttpException(
      "Unsplash's hourly search limit is used up. Try again later.",
      HttpStatus.TOO_MANY_REQUESTS,
    );
  log.error({ status: response.status }, "Unsplash refused a request");
  throw new BadGatewayException("Unsplash refused the request");
}

export async function searchPhotos(query: string, page: number) {
  const cacheKey = `${page}:${query.toLowerCase()}`;
  const cached = searches.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  const params = new URLSearchParams({
    query,
    page: String(page),
    per_page: String(PER_PAGE),
    orientation: "landscape",
    content_filter: "high",
  });
  const body = z
    .object({ total_pages: z.number(), results: z.array(z.unknown()) })
    .safeParse(await request(`/search/photos?${params.toString()}`));
  if (!body.success)
    throw new BadGatewayException("Unsplash sent an unexpected answer");

  const value = {
    results: body.data.results.flatMap((photo) => toPhoto(photo) ?? []),
    hasMore: page < body.data.total_pages,
  };
  const oldest = searches.keys().next().value;
  if (searches.size >= CACHE_MAX && oldest !== undefined)
    searches.delete(oldest);
  searches.set(cacheKey, { at: Date.now(), value });
  return value;
}

export async function getPhoto(photoId: string) {
  const photo = toPhoto(
    await request(`/photos/${encodeURIComponent(photoId)}`),
  );
  if (!photo) throw new NotFoundException("Photo not found");
  return photo;
}

/** Tells Unsplash a photo was put to use. Never holds up or fails the change. */
export function reportPhotoUsed(photoId: string) {
  if (!isUnsplashEnabled()) return;
  void request(`/photos/${encodeURIComponent(photoId)}/download`).catch(
    () => undefined,
  );
}

export const clearSearchCache = () => searches.clear();
