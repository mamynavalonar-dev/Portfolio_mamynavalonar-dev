import { requireAdminUser, adminErrorResponse } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { scheduleAdminPublicRefresh } from "@/lib/adminPublicRefresh";
import { createAdminRecord } from "@/lib/adminCreate";
import { readRequestBody, RequestBodyError } from "@/lib/requestBody";
import { isSameOriginRequest } from "@/lib/sameOrigin";
import { PROJECT_PUBLIC_COLUMNS } from "@/lib/publicFields";
import { ContentValidationError, UUID_PATTERN } from "@/lib/portfolioContentValidation";
import { MEDIA_FORMATS, MONTAGE_BUCKET, mediaPaths, montageFiles, validateMedia } from "@/lib/montages";
import type { Project } from "@/types";

const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const problem = (message: string, status: number) => json({ message }, status);
type Bucket = ReturnType<ReturnType<typeof createSupabaseAdmin>["storage"]["from"]>;

async function sign(bucket: Bucket, path: string) {
  const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: false });
  if (error || !data) throw new RequestBodyError("La préparation de l’envoi a échoué. Vérifiez le stockage des montages.", 400);
  return { path, token: data.token };
}

async function verifiedUrl(bucket: Bucket, path: string) {
  const { data } = await bucket.info(path);
  if (!data) throw new ContentValidationError("Fichier introuvable. Réessayez l’envoi.");
  const type = validateMedia(data.contentType ?? data.metadata?.mimetype, data.size ?? data.metadata?.size);
  if (!path.endsWith("." + MEDIA_FORMATS[type])) throw new ContentValidationError("Format de fichier incohérent.");
  return bucket.getPublicUrl(path).data.publicUrl;
}

async function handle(request: Request) {
  try {
    if (!isSameOriginRequest(request)) return problem("Origine refusée.", 403);
    await requireAdminUser();
    const input = JSON.parse(new TextDecoder().decode(await readRequestBody(request, 12_000)));
    if (typeof input?.id !== "string" || !UUID_PATTERN.test(input.id)) return problem("Identifiant invalide.", 400);
    const id: string = input.id;
    const client = createSupabaseAdmin();
    const bucket = client.storage.from(MONTAGE_BUCKET);

    // Le navigateur envoie les fichiers directement à Storage. Seuls les
    // chemins aléatoires créés ici sont signés, jamais une URL du formulaire.
    if (request.method === "POST") {
      const type = validateMedia(input.type, input.size);
      const filename = crypto.randomUUID() + "." + MEDIA_FORMATS[type];
      const paths = mediaPaths(id, filename);
      const [image, video] = await Promise.all([sign(bucket, paths.image), paths.video && sign(bucket, paths.video)]);
      return json({ filename, image, video });
    }

    const deleting = request.method === "DELETE";
    let current: Project | null = null;
    if (deleting || input.updatedAt != null) {
      if (typeof input.updatedAt !== "string") return problem("Version manquante.", 400);
      const read = await client.from("projects").select(PROJECT_PUBLIC_COLUMNS).eq("id", id).maybeSingle();
      if (read.error) return problem("Lecture du montage indisponible.", 503);
      current = read.data;
      if (!current || !montageFiles(current) || current.updated_at !== input.updatedAt) {
        return problem("Le montage a changé ou a été supprimé. Actualisez la liste.", 409);
      }
    }

    let saved: Record<string, unknown> | null = null;
    if (deleting) {
      const result = await client.from("projects").delete().eq("id", id)
        .eq("updated_at", input.updatedAt).select("id").maybeSingle();
      if (result.error || !result.data) return problem("Suppression non confirmée. Actualisez la liste.", 409);
    } else {
      const title = typeof input.title === "string" ? input.title.trim() : "";
      if (!title || title.length > 120 || typeof input.description !== "string" || input.description.length > 1200) {
        return problem("Vérifiez le titre et la description.", 400);
      }
      let image = current?.image_url;
      let video = current?.live_url ?? null;
      if (typeof input.filename === "string") {
        const paths = mediaPaths(id, input.filename);
        [image, video] = await Promise.all([
          verifiedUrl(bucket, paths.image), paths.video && verifiedUrl(bucket, paths.video),
        ]);
      }
      if (!image) return problem("Ajoutez une photo ou une vidéo.", 400);
      const values = { title, description: input.description.trim(), image_url: image, image_urls: [image], live_url: video };
      const result = current
        ? await client.from("projects").update(values).eq("id", id).eq("updated_at", input.updatedAt)
          .select(PROJECT_PUBLIC_COLUMNS).maybeSingle()
        : await createAdminRecord(client, "projects", {
          id, ...values, github_url: null, technologies: [], key_features: [],
        }, PROJECT_PUBLIC_COLUMNS);
      if (result.error || !result.data) return problem("Enregistrement non confirmé. Vérifiez la liste avant de réessayer.", 409);
      saved = result.data;
    }

    scheduleAdminPublicRefresh();
    // Une réponse perdue peut masquer une écriture réussie. Ne retirer les
    // anciens fichiers qu'après confirmation SQL et uniquement dans ce dossier.
    const previous = current && montageFiles(current);
    let cleanupFailed = false;
    if (previous && (deleting || saved?.image_url !== current?.image_url)) {
      const paths = previous.video ? [previous.image, previous.video] : [previous.image];
      try { cleanupFailed = Boolean((await bucket.remove(paths)).error); }
      catch { cleanupFailed = true; }
    }
    return json({ project: saved, cleanupFailed });
  } catch (error) {
    if (error instanceof SyntaxError) return problem("Requête invalide.", 400);
    if (error instanceof RequestBodyError) return problem(error.message, error.status);
    if (error instanceof ContentValidationError) return problem(error.message, 400);
    return adminErrorResponse(error);
  }
}

export { handle as POST, handle as PUT, handle as DELETE };
