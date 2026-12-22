import { supabase } from "@/lib/supabase";
import { MONTAGE_BUCKET, validateMedia } from "@/lib/montages";

type Target = { path: string; token: string };
type UploadPlan = { filename: string; image: Target; video: Target | null };

export async function montageRequest<T>(method: "POST" | "PUT" | "DELETE", body: object): Promise<T> {
  const response = await fetch("/api/admin/montages", {
    method, headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), credentials: "same-origin", cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Opération non confirmée. Actualisez la liste.");
  return result;
}

// Une seule capture locale pour la grille. Aucun téléchargement de vidéo
// n'est nécessaire pour afficher la liste des montages.
async function captureCover(file: File) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        reject(new Error("Vidéo illisible. Essayez un MP4 encodé en H.264 ou un WebM compatible avec votre navigateur."));
      };
      const timer = window.setTimeout(fail, 20_000);
      video.onerror = fail;
      // Certains WebM enregistrés par le navigateur n'ont ni index ni durée.
      // Leur première image est lisible même si une recherche ne finit jamais.
      video.onloadeddata = () => {
        if (!video.videoWidth || !video.videoHeight) return fail();
        clearTimeout(timer);
        resolve();
      };
      video.src = url;
    });
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer la couverture.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob) throw new Error("Impossible de créer la couverture.");
    return new File([blob], "couverture.jpg", { type: "image/jpeg" });
  } finally {
    video.onerror = video.onloadeddata = null;
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function upload(target: Target, file: File) {
  const { error } = await supabase.storage.from(MONTAGE_BUCKET)
    .uploadToSignedUrl(target.path, target.token, file, { contentType: file.type, cacheControl: "3600" });
  if (error) throw new Error("L’envoi a échoué. Vérifiez votre connexion et l’espace disponible, puis réessayez.");
}

export async function uploadMontage(id: string, file: File, status: (message: string) => void) {
  const video = validateMedia(file.type, file.size).startsWith("video/");
  status(video ? "Création de la couverture…" : "Préparation de la photo…");
  const image = video ? await captureCover(file) : file;
  const source = video ? file : image;
  const plan = await montageRequest<UploadPlan>("POST", { id, type: source.type, size: source.size });
  status(video ? "Envoi de la vidéo et de sa couverture…" : "Envoi de la photo…");
  await upload(plan.image, image);
  if (plan.video) await upload(plan.video, file);
  return plan.filename;
}
