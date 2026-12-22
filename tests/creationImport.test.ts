import { afterEach, describe, expect, it, vi } from "vitest";
import { zipSync } from "fflate";
import { prepareCreation } from "@/lib/creationImport";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("imports de créations", () => {
  it.each(["video/mp4", "video/webm", "video/quicktime", "video/x-m4v", "video/ogg", "video/x-matroska"])(
    "préserve la source %s pour la capture de couverture", async (type) => {
      const source = new File(["clip"], "film", { type });
      expect((await prepareCreation(source)).file).toBe(source);
    },
  );
  it("indique comment exporter un projet Premiere Pro", async () => {
    await expect(prepareCreation(new File(["projet"], "pub.prproj"))).rejects.toThrow("MP4");
  });
  it("refuse un PSD sans en-tête valide", async () => {
    await expect(prepareCreation(new File(["invalide"], "visuel.psd"))).rejects.toThrow("PSD");
  });
  it("ne propose que la miniature intégrée au FIG, sans les sources", async () => {
    vi.stubGlobal("Image", class { decode = async () => {}; });
    const archive = zipSync({ "thumbnail.png": new Uint8Array([1, 2, 3]), "canvas.fig": new Uint8Array([4, 5, 6]) });
    const result = await prepareCreation(new File([new Uint8Array(archive)], "cadre.fig"));
    expect(result.file.type).toBe("image/png");
    expect(result.file.name).toBe("miniature.png");
    expect(result.note).toContain("miniature");
    expect(new Uint8Array(await result.file.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });
  it("demande un export quand un fichier FIG ne contient pas de miniature", async () => {
    const archive = zipSync({ "canvas.fig": new Uint8Array([1]) });
    await expect(prepareCreation(new File([new Uint8Array(archive)], "cadre.fig"))).rejects.toThrow("PNG ou SVG");
  });
  it("transforme le SVG en image matricielle avant l’envoi", async () => {
    vi.stubGlobal("Image", class { width = 500; height = 200; decode = async () => {}; });
    vi.stubGlobal("document", { createElement: () => ({
      getContext: () => ({ drawImage: vi.fn() }),
      toBlob: (callback: (blob: Blob) => void) => callback(new Blob(["image"], { type: "image/webp" })),
    }) });
    const result = await prepareCreation(new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));
    expect(result.file.type).toBe("image/webp");
    expect(await result.file.text()).toBe("image");
  });
});
