import { MEDIA_FORMATS, validateMedia } from "@/lib/montages";

const MiB = 1024 * 1024;
const MAX_EDGE = 2400;
const conversionError = "Aperçu impossible. Exportez la création en PNG, JPEG ou MP4 avant de l’importer.";

function sizedCanvas(width: number, height: number) {
  if (!width || !height) throw new Error(conversionError);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return canvas;
}

async function renderImage(source: HTMLCanvasElement | HTMLImageElement) {
  const canvas = sizedCanvas(source.width, source.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error(conversionError);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.94));
  if (!blob) throw new Error(conversionError);
  return new File([blob], "visuel.webp", { type: blob.type });
}

async function imageFile(input: File) {
  const image = new Image();
  const url = URL.createObjectURL(input);
  try {
    image.src = url;
    await image.decode();
    // Conserver les animations et la transparence des exports déjà adaptés.
    if (Object.hasOwn(MEDIA_FORMATS, input.type) && input.size <= 10 * MiB) return input;
    if (input.type === "image/gif") throw new Error("Le GIF doit peser au maximum 10 Mio.");
    return await renderImage(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function photoshop(file: File) {
  const bytes = await file.arrayBuffer();
  const header = new DataView(bytes);
  if (header.byteLength < 26 || header.getUint32(0) !== 0x38425053 ||
    header.getUint32(14) * header.getUint32(18) > 32_000_000) {
    throw new Error("PSD invalide ou supérieur à 32 mégapixels. Exportez un PNG depuis Photoshop.");
  }
  const { readPsd } = await import("ag-psd");
  const { canvas } = readPsd(bytes, {
    skipLayerImageData: true, skipThumbnail: true, skipLinkedFilesData: true,
  });
  if (!canvas) throw new Error(conversionError);
  return renderImage(canvas);
}

async function figma(file: File) {
  const { unzipSync } = await import("fflate");
  // N'extraire que la miniature intégrée aux archives FIG qui en disposent.
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => entry.name === "thumbnail.png" && entry.originalSize <= 10 * MiB,
  });
  const thumbnail = files["thumbnail.png"];
  if (!thumbnail) throw new Error("Cette maquette ne contient pas de miniature. Exportez le cadre en PNG ou SVG depuis Figma.");
  return imageFile(new File([new Uint8Array(thumbnail)], "miniature.png", { type: "image/png" }));
}

async function pdfCover(file: File) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdf.getDocument({ data: await file.arrayBuffer(), maxImageSize: 32_000_000, enableXfa: false });
  try {
    const page = await (await task.promise).getPage(1);
    const initial = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, MAX_EDGE / Math.max(initial.width, initial.height)) });
    const canvas = sizedCanvas(viewport.width, viewport.height);
    await page.render({ canvas, viewport }).promise;
    return await renderImage(canvas);
  } finally {
    await task.destroy();
  }
}

export async function prepareCreation(source: File) {
  const ext = source.name.split(".").pop()?.toLowerCase();
  if (ext === "prproj") throw new Error("Dans Premiere Pro, exportez le montage au format H.264 puis importez le MP4 obtenu.");
  if (!source.size || source.size > (ext === "psd" ? 128 : 50) * MiB) {
    throw new Error("Fichier vide ou trop lourd. Maximum 50 Mio par import, 128 Mio pour un PSD.");
  }

  let file: File;
  let note = "";
  try {
    if (ext === "psd") {
      file = await photoshop(source);
      note = "Seule l’image aplatie sera publiée. Le PSD reste sur votre appareil.";
    } else if (ext === "fig") {
      file = await figma(source);
      note = "Seule la miniature Figma sera publiée. Pour une page précise, importez son export PNG ou SVG.";
    } else if (ext === "pdf" || source.type === "application/pdf") {
      file = await pdfCover(source);
      note = "Seule la première page sera publiée sous forme d’image.";
    } else {
      const mime = Object.entries(MEDIA_FORMATS).find(([, suffix]) => suffix === ext)?.[0];
      const typed = !source.type && mime ? new File([source], source.name, { type: mime }) : source;
      file = typed.type.startsWith("video/") ? typed : await imageFile(typed);
    }
  } catch {
    if (ext === "fig") throw new Error("Miniature Figma indisponible. Exportez le cadre en PNG ou SVG.");
    if (ext === "psd") throw new Error("Aperçu PSD indisponible. Essayez un PSD avec compatibilité maximale ou un export PNG.");
    throw new Error(conversionError);
  }
  validateMedia(file.type, file.size);
  return { file, note };
}
