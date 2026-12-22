import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  auth: vi.fn(), admin: vi.fn(), sign: vi.fn(), info: vi.fn(), remove: vi.fn(), refresh: vi.fn(),
  insert: vi.fn(), update: vi.fn(), delete: vi.fn(), eq: vi.fn(), single: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/adminAuth", () => ({
  requireAdminUser: mock.auth,
  adminErrorResponse: (error: { status: number }) => Response.json({}, { status: error.status ?? 500 }),
}));
vi.mock("@/lib/supabaseAdmin", () => ({ createSupabaseAdmin: mock.admin }));
vi.mock("@/lib/adminPublicRefresh", () => ({ scheduleAdminPublicRefresh: mock.refresh }));
import { POST, PUT, DELETE } from "@/app/api/admin/montages/route";

const id = "22222222-2222-4222-8222-222222222222";
const revision = "33333333-3333-4333-8333-333333333333";
const storage = "https://example.supabase.co";
const prefix = storage + "/storage/v1/object/public/montages/";
const image = id + "/" + revision + ".jpg";
const video = id + "/" + revision + ".mp4";
const updatedAt = "2026-12-01T09:00:00.000Z";
const current = { id, title: "Clip", description: "", image_url: prefix + image, live_url: prefix + video, updated_at: updatedAt };
const body = { id, filename: revision + ".mp4", title: " Clip ", description: "" };
const request = (method: string, value: object, origin = "https://portfolio.test") =>
  new Request("https://portfolio.test/api/admin/montages", { method, headers: { origin }, body: JSON.stringify(value) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", storage);
  const query = {
    eq: mock.eq, insert: mock.insert, update: mock.update, delete: mock.delete,
    select: vi.fn(), abortSignal: vi.fn(), maybeSingle: mock.single,
  };
  for (const method of [mock.eq, mock.insert, mock.update, mock.delete, query.select, query.abortSignal]) method.mockReturnValue(query);
  mock.single.mockResolvedValue({ data: current, error: null });
  mock.sign.mockResolvedValue({ data: { token: "signed" } });
  mock.remove.mockResolvedValue({ error: null });
  mock.info.mockImplementation((path: string) => ({ data: { size: 42, contentType: path.endsWith(".jpg") ? "image/jpeg" : "video/mp4" } }));
  mock.admin.mockReturnValue({ from: () => query, storage: { from: () => ({
    createSignedUploadUrl: mock.sign, info: mock.info, remove: mock.remove,
    getPublicUrl: (path: string) => ({ data: { publicUrl: prefix + path } }),
  }) } });
});
afterEach(() => vi.unstubAllEnvs());

describe("API des montages", () => {
  it("refuse les autres origines et les utilisateurs non administrateurs", async () => {
    expect((await POST(request("POST", body, "https://outside.test"))).status).toBe(403);
    mock.auth.mockRejectedValue({ status: 401 });
    for (const [method, handler] of [["PUT", PUT], ["POST", POST], ["DELETE", DELETE]] as const) {
      expect((await handler(request(method, body))).status).toBe(401);
    }
    expect(mock.admin).not.toHaveBeenCalled();
  });
  it("ne signe que deux chemins générés pour une vidéo valide", async () => {
    expect((await POST(request("POST", { id, type: "text/html", size: 32 }))).status).toBe(400);
    expect(mock.sign).not.toHaveBeenCalled();
    const response = await POST(request("POST", { id, type: "video/webm", size: 42, path: "../other" }));
    const plan = await response.json();
    expect(plan.video.path).toBe(id + "/" + plan.filename);
    expect(plan.image.path).toBe(plan.video.path.replace(".webm", ".jpg"));
    expect(mock.sign).toHaveBeenCalledTimes(2);
    expect(mock.sign).toHaveBeenCalledWith(plan.video.path, { upsert: false });
  });
  it("vérifie les fichiers stockés avant publication et recalcule les URL", async () => {
    mock.info.mockResolvedValueOnce({ data: null });
    expect((await PUT(request("PUT", body))).status).toBe(400);
    expect(mock.insert).not.toHaveBeenCalled();
    expect((await PUT(request("PUT", { ...body, live_url: "https://outside.test" }))).status).toBe(200);
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ title: "Clip", image_url: prefix + image, live_url: prefix + video }));
    expect(mock.refresh).toHaveBeenCalledTimes(1);
  });
  it("modifie le texte sans transfert et conserve les fichiers", async () => {
    const response = await PUT(request("PUT", { id, updatedAt, title: "Nouveau", description: "" }));
    expect(response.status).toBe(200);
    expect(mock.update).toHaveBeenCalledWith(expect.objectContaining({ title: "Nouveau", live_url: prefix + video }));
    expect(mock.eq).toHaveBeenCalledWith("updated_at", updatedAt);
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("ne touche pas à un projet ordinaire ni aux fichiers d’une suppression non confirmée", async () => {
    mock.single.mockResolvedValueOnce({ data: { ...current, image_url: "/assets/ordinary.webp" } });
    expect((await DELETE(request("DELETE", { id, updatedAt }))).status).toBe(409);
    expect(mock.delete).not.toHaveBeenCalled();
    mock.single.mockResolvedValueOnce({ data: current }).mockResolvedValueOnce({ data: null, error: {} });
    expect((await DELETE(request("DELETE", { id, updatedAt }))).status).toBe(409);
    expect(mock.remove).not.toHaveBeenCalled();
    expect(mock.refresh).not.toHaveBeenCalled();
    expect((await DELETE(request("DELETE", { id, updatedAt }))).status).toBe(200);
    expect(mock.remove).toHaveBeenCalledWith([image, video]);
  });
});
