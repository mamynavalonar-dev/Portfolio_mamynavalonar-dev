import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMontage, mediaPaths, montageFiles, validateMedia } from "@/lib/montages";
import MontageGallery, { MontageViewer } from "@/components/sections/MontageGallery";
import type { Montage } from "@/lib/montages";

const id = "22222222-2222-4222-8222-222222222222";
const revision = "33333333-3333-4333-8333-333333333333";
const storage = "https://storage.test";
const base = storage + "/storage/v1/object/public/montages/";
const photo: Montage = {
  id, title: "Affiche", description: "Création graphique", created_at: "2026-10-01",
  image_url: base + id + "/" + revision + ".jpg", live_url: null, image_urls: [],
  github_url: null, technologies: [], key_features: [],
};
const video = { ...photo, title: "Court métrage", live_url: base + id + "/" + revision + ".mp4" };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", storage);
  vi.stubGlobal("React", React);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("montages publics", () => {
  it("sépare les montages des projets sans classer un lien externe comme vidéo", () => {
    expect(isMontage(photo)).toBe(true);
    expect(isMontage(video)).toBe(true);
    expect(montageFiles(video)).toEqual({ image: id + "/" + revision + ".jpg", video: id + "/" + revision + ".mp4" });
    expect(isMontage({ ...video, live_url: "https://outside.test/movie.mp4" })).toBe(false);
    expect(isMontage({ ...photo, image_url: photo.image_url.replace("montages", "projects") })).toBe(false);
    expect(isMontage({ ...photo, id: revision })).toBe(false);
    expect(isMontage({ ...video, image_url: photo.image_url + "?other" })).toBe(false);
  });
  it("limite taille, type et chemins de stockage", () => {
    expect(validateMedia("video/webm", 50 * 1024 * 1024)).toBe("video/webm");
    expect(() => validateMedia("video/mp4", 50 * 1024 * 1024 + 1)).toThrow();
    expect(() => validateMedia("image/jpeg", 11 * 1024 * 1024)).toThrow();
    expect(() => validateMedia("image/svg+xml", 42)).toThrow();
    expect(() => validateMedia("image/png", 0)).toThrow();
    expect(() => mediaPaths(id, "../" + revision + ".png")).toThrow();
    expect(() => mediaPaths(id, revision + ".webm.html")).toThrow();
  });
  it("utilise les couvertures dans la grille et un lecteur sans lecture automatique à l’ouverture", () => {
    const grid = renderToStaticMarkup(createElement(MontageGallery, { items: [photo, { ...video, id: revision }] }));
    expect(grid).toContain("Agrandir la photo");
    expect(grid).toContain("Voir la vidéo");
    expect(grid).not.toContain(".mp4");
    const viewer = renderToStaticMarkup(createElement(MontageViewer, { item: video, standalone: true }));
    expect(viewer).toContain("<video");
    expect(viewer).toContain("controls");
    expect(viewer).toContain(video.live_url);
    expect(viewer).not.toMatch(/autoplay/i);
    expect(renderToStaticMarkup(createElement(MontageViewer, { item: photo }))).not.toContain("<video");
  });
});
