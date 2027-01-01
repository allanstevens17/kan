import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { env } from "@kan/shared/env";

import { env as serverEnv } from "~/env";

// Fork addition: the other addresses this site answers on, as listed for sign-in.
function matchTrustedOrigin(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return serverEnv.BETTER_AUTH_TRUSTED_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .find((origin) => URL.canParse(origin) && new URL(origin).host === host);
}

function resolveLoginUrl(request: NextRequest) {
  const trustedOrigin = matchTrustedOrigin(request);
  if (trustedOrigin) return new URL("/login", trustedOrigin);

  const publicBaseUrl = env("NEXT_PUBLIC_BASE_URL");

  if (publicBaseUrl?.length) {
    try {
      return new URL("/login", publicBaseUrl);
    } catch {
      // Runtime-injected values may bypass the build-time environment schema.
    }
  }

  return new URL("/login", request.url);
}

/** About the hosted service kan.bn, and not true of any other server. */
const HOSTED_PAGES = ["/pricing", "/terms", "/privacy", "/oss-friends"];

export function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/forgot-password" &&
    env("NEXT_PUBLIC_DISABLE_EMAIL")?.toLowerCase() === "true"
  ) {
    return NextResponse.redirect(resolveLoginUrl(request));
  }

  if (env("NEXT_PUBLIC_KAN_ENV") !== "cloud") {
    if (request.nextUrl.pathname === "/") {
      return NextResponse.redirect(resolveLoginUrl(request));
    }
    if (HOSTED_PAGES.includes(request.nextUrl.pathname)) {
      return NextResponse.rewrite(new URL("/404", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/forgot-password",
    "/pricing",
    "/terms",
    "/privacy",
    "/oss-friends",
  ],
};
