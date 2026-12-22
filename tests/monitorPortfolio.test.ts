import { describe, expect, it } from "vitest";
import { checkPortfolio, dependencyReport, notificationFor, readMonitorConfig, sendTelegram } from "../scripts/monitor-portfolio.mjs";

const environment = {
  MONITOR_SITE_URL: "https://portfolio.test",
  MONITOR_SUPABASE_URL: "https://storage.test",
  MONITOR_SUPABASE_ANON_KEY: "public-test-key",
};
function fixture({ databaseDown = false, imageDown = false, external = false, emptyProjects = false } = {}) {
  return async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!["portfolio.test", "storage.test"].includes(url.hostname)) throw new Error("Unexpected external request");
    if (url.pathname === "/") return new Response('<main data-portfolio-content="">Portfolio</main>');
    if (url.pathname === "/api/comments") return Response.json({ ok: true, comments: [] });
    if (url.pathname === "/api/cv/download") return new Response(null, { status: 307, headers: { location: "https://storage.test/signed" } });
    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.split("/").at(-1);
      if (["admin_users", "contact_messages", "comment_likes", "comment_submissions", "public_request_attempts", "portfolio_cv"].includes(table!)) return Response.json({ code: "42501" }, { status: 401 });
      if (table === "projects") {
        if (databaseDown) return Response.json({ message: "sensitive provider details" }, { status: 503 });
        if (emptyProjects) return Response.json([]);
        return Response.json([{ id: "1", image_url: external ? "https://outside.test/private" : "https://storage.test/storage/v1/object/public/projects/cover.webp" }]);
      }
      return Response.json(["certificates", "tech_stack"].includes(table!) ? [{ id: "1" }] : []);
    }
    if (options?.headers && new Headers(options.headers).has("apikey")) throw new Error("Credential sent to image host");
    return new Response(null, { status: imageDown ? 404 : 200, headers: { "content-type": "image/webp" } });
  };
}
describe("external portfolio monitoring", () => {
  it("checks montage posters and video headers without requesting external project links", async () => {
    const fallback = fixture();
    const base = "https://storage.test/storage/v1/object/public/montages/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333";
    const methods: string[] = [];
    const fetchImpl = async (input: string | URL | Request, options?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname === "/rest/v1/projects") return Response.json([
        { image_url: base + ".jpg", live_url: base + ".mp4" },
        { live_url: "https://outside.test/movie.mp4" },
      ]);
      if (url.href === base + ".mp4") {
        methods.push(options?.method ?? "GET");
        return new Response(null, { status: 404 });
      }
      return fallback(input, options);
    };
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl, retryDelay: 0 });
    expect(methods).toEqual(["HEAD", "HEAD"]);
    expect(result.checkedImages).toBe(1);
    expect(result.checkedVideos).toBe(1);
    expect(result.issues).toEqual([expect.objectContaining({ id: expect.stringMatching(/^video:/) })]);
  });
  it("finds a database outage even while the cached homepage returns 200", async () => {
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl: fixture({ databaseDown: true }), retryDelay: 0 });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue: { id: string }) => issue.id === "database:projects")).toBe(true);
    expect(JSON.stringify(result)).not.toContain("sensitive provider details");
  });
  it("detects a public policy regression that hides populated content behind a 200 response", async () => {
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl: fixture({ emptyProjects: true }), retryDelay: 0 });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue: { id: string }) => issue.id === "database:projects")).toBe(true);
  });
  it("reports a missing image even when all table reads succeed", async () => {
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl: fixture({ imageDown: true }), retryDelay: 0 });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue: { id: string }) => issue.id.startsWith("image:"))).toBe(true);
  });
  it("does not fetch arbitrary external image URLs or give them credentials", async () => {
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl: fixture({ external: true }), retryDelay: 0 });
    expect(result.ok).toBe(true);
    expect(result.skippedExternalImages).toBe(1);
  });
  it("rejects server keys and credential-bearing URLs", () => {
    expect(() => readMonitorConfig({ ...environment, MONITOR_SUPABASE_ANON_KEY: "sb_secret_do-not-use" })).toThrow();
    expect(() => readMonitorConfig({ ...environment, MONITOR_SITE_URL: "https://user:password@portfolio.test" })).toThrow();
  });
  it("alerts once per incident and once on recovery", () => {
    const down = { ok: false, issues: [{ id: "database:projects", message: "HTTP 503" }] };
    const first = notificationFor(null, down);
    expect(first?.text).toContain("PANNE");
    expect(notificationFor(first?.state, down)).toBeNull();
    expect(notificationFor(first?.state, { ok: true, issues: [] })?.text).toContain("RÉTABLI");
    expect(notificationFor(null, { ok: true, issues: [] })).toBeNull();
  });
  it("rejects a Telegram application error without exposing its token", async () => {
    const token = "123456:" + "private".repeat(5);
    try {
      await sendTelegram({ telegramToken: token, telegramChat: "123" }, "Test", async () => Response.json({ ok: false }));
      throw new Error("Expected a delivery failure");
    } catch (error) {
      expect(String(error)).toContain("Telegram");
      expect(String(error)).not.toContain(token);
    }
  });
  it("stops incomplete monitoring at its total time budget", async () => {
    const result = await checkPortfolio(readMonitorConfig(environment), { fetchImpl: fixture(), retryDelay: 0, budgetMs: 0 });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue: { id: string }) => issue.id === "monitor:deadline")).toBe(true);
  });
  it("does not treat a failed registry audit as a clean dependency report", () => {
    expect(dependencyReport({ error: { message: "private registry error" } }).ok).toBe(false);
    expect(JSON.stringify(dependencyReport({ error: { message: "private registry error" } }))).not.toContain("private registry error");
    expect(dependencyReport({ advisories: {}, metadata: { vulnerabilities: {} } }).ok).toBe(true);
  });
});
