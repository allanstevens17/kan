import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "@kan/shared/env";

import { proxy } from "./proxy";

vi.mock("@kan/shared/env", () => ({
  env: vi.fn(),
}));

const serverEnv = vi.hoisted(() => ({ BETTER_AUTH_TRUSTED_ORIGINS: "" }));
vi.mock("~/env", () => ({ env: serverEnv }));

const mockedEnv = vi.mocked(env);

describe("proxy", () => {
  beforeEach(() => {
    mockedEnv.mockReset();
  });

  it("uses the configured public URL for self-hosted login redirects", () => {
    mockedEnv.mockImplementation((key) => {
      if (key === "NEXT_PUBLIC_BASE_URL") return "https://kan.example.com";
      if (key === "NEXT_PUBLIC_KAN_ENV") return "self-hosted";
    });

    const response = proxy(new NextRequest("http://localhost:3000/"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://kan.example.com/login",
    );
  });

  it("only has the pages about kan.bn on kan.bn", () => {
    const open = (kanEnv: string | undefined) => {
      mockedEnv.mockImplementation((key) =>
        key === "NEXT_PUBLIC_KAN_ENV" ? kanEnv : undefined,
      );
      return proxy(new NextRequest("http://localhost:3000/terms")).headers.get(
        "x-middleware-rewrite",
      );
    };
    expect(open(undefined)).toBe("http://localhost:3000/404");
    expect(open("cloud")).toBeNull();
  });

  describe("with a second address", () => {
    beforeEach(() => {
      serverEnv.BETTER_AUTH_TRUSTED_ORIGINS =
        "not-a-url, https://kan.second.example";
      mockedEnv.mockImplementation((key) => {
        if (key === "NEXT_PUBLIC_BASE_URL") return "https://kan.example.com";
      });
    });
    afterEach(() => {
      serverEnv.BETTER_AUTH_TRUSTED_ORIGINS = "";
    });

    it.each([
      ["kan.second.example", "https://kan.second.example/login"],
      ["kan.example.com", "https://kan.example.com/login"],
      ["evil.example", "https://kan.example.com/login"],
    ])("sends a visitor to %s to %s", (host, location) => {
      const response = proxy(
        new NextRequest("http://localhost:3000/", { headers: { host } }),
      );

      expect(response.headers.get("location")).toBe(location);
    });
  });

  it.each([undefined, ""])(
    "falls back to the request URL when the public URL is %s",
    (publicBaseUrl) => {
      mockedEnv.mockImplementation((key) => {
        if (key === "NEXT_PUBLIC_BASE_URL") return publicBaseUrl;
        if (key === "NEXT_PUBLIC_KAN_ENV") return "self-hosted";
      });

      const response = proxy(new NextRequest("http://localhost:3000/"));

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/login",
      );
    },
  );

  it("falls back to the request URL when the public URL is malformed", () => {
    mockedEnv.mockImplementation((key) => {
      if (key === "NEXT_PUBLIC_BASE_URL") return "kan.example.com";
      if (key === "NEXT_PUBLIC_KAN_ENV") return "self-hosted";
    });

    const response = proxy(new NextRequest("http://localhost:3000/"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
  });

  it("redirects /forgot-password to login when email is disabled", () => {
    mockedEnv.mockImplementation((key) => {
      if (key === "NEXT_PUBLIC_BASE_URL") return "https://kan.example.com";
      if (key === "NEXT_PUBLIC_DISABLE_EMAIL") return "true";
    });

    const response = proxy(
      new NextRequest("http://localhost:3000/forgot-password"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://kan.example.com/login",
    );
  });

  it.each([undefined, "", "false"])(
    "does not redirect /forgot-password when email is disabled is %s",
    (disableEmail) => {
      mockedEnv.mockImplementation((key) => {
        if (key === "NEXT_PUBLIC_DISABLE_EMAIL") return disableEmail;
        if (key === "NEXT_PUBLIC_KAN_ENV") return "cloud";
      });

      const response = proxy(
        new NextRequest("http://localhost:3000/forgot-password"),
      );

      expect(response.headers.get("location")).toBeNull();
    },
  );
});
