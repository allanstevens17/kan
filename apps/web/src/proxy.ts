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

export function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/forgot-password" &&
    env("NEXT_PUBLIC_DISABLE_EMAIL")?.toLowerCase() === "true"
  ) {
    return NextResponse.redirect(resolveLoginUrl(request));
  }

  if (request.nextUrl.pathname === "/") {
    if (env("NEXT_PUBLIC_KAN_ENV") !== "cloud") {
      return NextResponse.redirect(resolveLoginUrl(request));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/forgot-password"],
};
