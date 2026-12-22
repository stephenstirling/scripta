/**
 * Unit tests for buildMobileRouteUrl.
 *
 * Regression guard: the SaaS frontend is served under a base path (e.g.
 * `/app`), and `/mobile-sign` is a public route that only matches under that
 * base path. The backend advertises `frontendUrl` as a bare origin (no
 * subpath), so the generated QR URL must still carry the base path. Dropping it
 * sent phones to the auth-gated catch-all route / login page.
 */

import { describe, test, expect } from "vitest";
import { buildMobileRouteUrl } from "@app/utils/mobileScannerUrl";

const sessionId = "abc-123";

describe("buildMobileRouteUrl", () => {
  test("routes other mobile pages (mobile-sign) with the base path", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://app.scripta.example",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("configured URL with subpath keeps the route un-doubled", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://host.example/app/",
        sessionId,
        origin: "https://elsewhere.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://host.example/app/mobile-sign?session=abc-123");
  });

  test("no configured URL falls back to origin + base path", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "",
        sessionId,
        origin: "http://192.168.1.20:8080",
        basePath: "",
        routePath: "mobile-sign",
      }),
    ).toBe("http://192.168.1.20:8080/mobile-sign?session=abc-123");
  });
});

describe("buildMobileRouteUrl base path", () => {
  test("origin-only frontendUrl keeps the app base path (SaaS web regression)", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://app.scripta.example",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("origin-only frontendUrl with a trailing slash keeps the app base path", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://app.scripta.example/",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("configured URL that already carries the subpath is used verbatim (no doubled base)", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://app.scripta.example/app",
        sessionId,
        origin: "https://elsewhere.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("configured URL subpath with trailing slash is normalized", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "https://host.example/app/",
        sessionId,
        origin: "https://host.example",
        basePath: "",
        routePath: "mobile-sign",
      }),
    ).toBe("https://host.example/app/mobile-sign?session=abc-123");
  });

  test("no base path and no configured URL uses the current origin", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "",
        sessionId,
        origin: "http://localhost:5173",
        basePath: "",
        routePath: "mobile-sign",
      }),
    ).toBe("http://localhost:5173/mobile-sign?session=abc-123");
  });

  test("empty configured URL falls back to origin + base path", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "   ",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("custom port (LAN/desktop) is preserved", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "http://192.168.1.50:8080",
        sessionId,
        origin: "http://localhost:8080",
        basePath: "",
        routePath: "mobile-sign",
      }),
    ).toBe("http://192.168.1.50:8080/mobile-sign?session=abc-123");
  });

  test("invalid configured URL falls back to the current origin + base path", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "not a url",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });

  test("non-http(s) configured URL is ignored (no javascript: injection)", () => {
    expect(
      buildMobileRouteUrl({
        configuredUrl: "javascript:alert(1)",
        sessionId,
        origin: "https://app.scripta.example",
        basePath: "/app",
        routePath: "mobile-sign",
      }),
    ).toBe("https://app.scripta.example/app/mobile-sign?session=abc-123");
  });
});
