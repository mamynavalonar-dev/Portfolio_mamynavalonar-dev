import type { Project } from "@/types";
import { ContentValidationError, UUID_PATTERN } from "@/lib/portfolioContentValidation";

export const MONTAGE_BUCKET = "montages";
export const MEDIA_FORMATS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/ogg": "ogv",
  "video/x-matroska": "mkv",
  "video/x-m4v": "m4v",
} as const;
export type MediaType = keyof typeof MEDIA_FORMATS;
export type Montage = Project & { image_url: string };

export function validateMedia(type: unknown, size: unknown): MediaType {
  if (typeof type !== "string" || !Object.hasOwn(MEDIA_FORMATS, type)) {
    throw new ContentValidationError("Format incompatible. Essayez une image PNG ou une vidéo MP4.");
  }
  const limit = type.startsWith("video/") ? 50 : 10;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0 || size > limit * 1024 * 1024) {
    throw new ContentValidationError(`Le fichier doit contenir des données et faire au maximum ${limit} Mio.`);
  }
  return type as MediaType;
}

// Un montage est un projet dont les fichiers appartiennent au répertoire de
// son UUID dans le bucket réservé. Aucun lien de démonstration n'est interprété
// comme une vidéo externe et aucun nom de fichier utilisateur n'est repris.
export function mediaPaths(id: string, filename: string) {
  const [revision, ext, ...extra] = filename.split(".");
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(revision) || extra.length ||
    !Object.values<string>(MEDIA_FORMATS).includes(ext)) {
    throw new ContentValidationError("Référence de montage invalide.");
  }
  const video = Object.entries(MEDIA_FORMATS).some(([mime, extension]) => mime.startsWith("video/") && ext === extension);
  return {
    image: `${id}/${revision}.${video ? "jpg" : ext}`,
    video: video ? `${id}/${filename}` : null,
  };
}

export function montageFiles(project: Project, storage = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  if (!storage || !project.image_url) return null;
  const prefix = `${storage.replace(/\/$/, "")}/storage/v1/object/public/${MONTAGE_BUCKET}/`;
  if (!project.image_url.startsWith(prefix)) return null;
  try {
    const filename = (project.live_url || project.image_url).split("/").pop() ?? "";
    const paths = mediaPaths(project.id, filename);
    return project.image_url === prefix + paths.image &&
      (paths.video ? project.live_url === prefix + paths.video : !project.live_url) ? paths : null;
  } catch {
    return null;
  }
}

export function isMontage(project: Project): project is Montage {
  return Boolean(montageFiles(project));
}
