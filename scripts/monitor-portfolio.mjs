import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const privateTables = ["admin_users", "contact_messages", "comment_likes", "comment_submissions", "public_request_attempts", "portfolio_cv"];
const tables = {
  projects: "id,image_url,image_urls,live_url", certificates: "id,image_url", tech_stack: "id,logo_url",
  portfolio_services: "id", portfolio_journey: "id,logo_url", portfolio_social_settings: "id", portfolio_social_links: "id",
};

function origin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error();
    return url.origin;
  } catch { throw new Error("Configuration du moniteur : URL HTTPS d'origine requise, sans identifiant."); }
}

export function readMonitorConfig(environment, requirePublicKey = true) {
  const anonKey = environment.MONITOR_SUPABASE_ANON_KEY ?? "";
  if (anonKey.startsWith("sb_secret_")) throw new Error("Le moniteur accepte uniquement une clé Supabase publique.");
  if (anonKey.startsWith("eyJ")) {
    try {
      if (JSON.parse(Buffer.from(anonKey.split(".")[1], "base64url").toString()).role !== "anon") throw new Error();
    } catch { throw new Error("Le moniteur accepte uniquement un JWT de rôle anon."); }
  }
  if (requirePublicKey && !anonKey) throw new Error("MONITOR_SUPABASE_ANON_KEY manquante.");
  const requiredCollections = (environment.MONITOR_REQUIRED_COLLECTIONS ?? "projects,certificates,tech_stack").split(",").map((name) => name.trim()).filter(Boolean);
  if (requiredCollections.some((name) => !Object.hasOwn(tables, name))) throw new Error("Collection requise inconnue dans la configuration du moniteur.");
  return {
    siteUrl: origin(environment.MONITOR_SITE_URL || "https://portfolio-mamynavalonar-dev.vercel.app"),
    supabaseUrl: origin(environment.MONITOR_SUPABASE_URL || "https://qnjkbawjatdtdzifbvcv.supabase.co"),
    anonKey, requiredCollections, telegramToken: environment.TELEGRAM_BOT_TOKEN ?? "", telegramChat: environment.TELEGRAM_CHAT_ID ?? "",
  };
}

async function textWithinLimit(response, max = 2_000_000) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new Error("Response size limit"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}

async function parallel(items, work) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (index < items.length) await work(items[index++]);
  }));
}

export async function checkPortfolio(config, { fetchImpl = fetch, retryDelay = 1000, budgetMs = 120_000 } = {}) {
  const issues = [];
  const deadline = Date.now() + budgetMs;
  const images = new Set();
  const videos = new Set();
  const videoPrefix = `${config.supabaseUrl}/storage/v1/object/public/montages/`;
  const covers = new Set();
  const authHeaders = { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}` };
  async function probe(id, url, options, validate) {
    let message = "Réponse réseau indisponible";
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        if (!issues.some((issue) => issue.id === "monitor:deadline")) issues.push({ id: "monitor:deadline", message: "Contrôle incomplet : budget global de temps dépassé." });
        return null;
      }
      let response;
      try {
        response = await fetchImpl(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(Math.min(10_000, remaining)), ...options });
        message = `HTTP ${response.status}${response.ok ? " — contenu ou permission inattendu" : ""}`;
        const result = await validate(response);
        if (result !== null) return result;
      } catch { message = "Délai réseau, réponse invalide ou trop volumineuse"; }
      finally { try { await response?.body?.cancel(); } catch { /* Corps déjà consommé. */ } }
      if (attempt === 0 && retryDelay > 0) await pause(retryDelay);
    }
    issues.push({ id, message });
    return null;
  }
  await probe("site:home", config.siteUrl, {}, async (response) => response.ok && (await textWithinLimit(response)).includes("data-portfolio-content") ? true : null);
  await parallel(Object.entries(tables), async ([table, columns]) => {
    const url = new URL(`/rest/v1/${table}`, config.supabaseUrl);
    url.searchParams.set("select", columns); url.searchParams.set("limit", "250");
    if (["portfolio_services", "portfolio_journey", "portfolio_social_links"].includes(table)) url.searchParams.set("published", "eq.true");
    const rows = await probe(`database:${table}`, url, { headers: authHeaders }, async (response) => {
      if (!response.ok) return null;
      const data = JSON.parse(await textWithinLimit(response));
      return Array.isArray(data) && data.every((row) => row !== null && typeof row === "object" && !Array.isArray(row)) &&
        (!config.requiredCollections.includes(table) || data.length > 0) ? data : null;
    });
    for (const row of rows ?? []) {
      for (const source of [row.image_url, row.logo_url, ...(Array.isArray(row.image_urls) ? row.image_urls : [])]) {
        if (typeof source === "string" && source.length > 0) images.add(source);
      }
      if (["projects", "certificates"].includes(table) && typeof row.image_url === "string") covers.add(row.image_url);
      // Ne jamais ouvrir les liens de démonstration d'un projet. Les vidéos
      // sont limitées aux objets du bucket de ce Supabase et sondées en HEAD.
      if (table === "projects" && typeof row.live_url === "string" &&
          row.live_url.startsWith(videoPrefix) &&
          /^[\da-f-]{36}\/[\da-f-]{36}\.(mp4|webm|mov|ogv|mkv|m4v)$/i.test(row.live_url.slice(videoPrefix.length))) {
        videos.add(row.live_url);
      }
    }
  });
  await parallel(privateTables, async (table) => {
    await probe(`permissions:${table}`, new URL(`/rest/v1/${table}?select=*&limit=0`, config.supabaseUrl), { headers: authHeaders }, async (response) => [401, 403].includes(response.status) ? true : null);
  });
  let skippedExternalImages = 0;
  const allowed = [];
  for (const source of [...images].sort()) {
    try {
      const url = new URL(source, config.siteUrl);
      if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash &&
        ((url.origin === config.supabaseUrl && /^\/storage\/v1\/object\/public\/(projects|certificates|tech-stack|montages)\//.test(url.pathname)) ||
         (url.origin === config.siteUrl && url.pathname.startsWith("/assets/")))) allowed.push(url.href);
      else skippedExternalImages++;
    } catch { skippedExternalImages++; }
  }
  if (allowed.length > 100) issues.push({ id: "images:coverage-limit", message: "Plus de 100 images : adapter le contrôle avant de déclarer une couverture complète." });
  await parallel(allowed.slice(0, 100), async (source) => {
    await probe(`image:${hash(source).slice(0, 12)}`, source, { method: "HEAD" }, async (response) => response.ok && response.headers.get("content-type")?.startsWith("image/") ? true : null);
  });
  if (videos.size > 100) issues.push({ id: "videos:coverage-limit", message: "Plus de 100 vidéos à contrôler." });
  await parallel([...videos].slice(0, 100), async (source) => {
    await probe(`video:${hash(source).slice(0, 12)}`, source, { method: "HEAD" },
      async (response) => response.ok && response.headers.get("content-type")?.startsWith("video/") ? true : null);
  });
  await parallel(allowed.filter((source) => covers.has(source) && !/\.svg$/i.test(new URL(source).pathname)).slice(0, 4), async (source) => {
    const url = new URL("/_next/image", config.siteUrl);
    url.searchParams.set("url", source); url.searchParams.set("w", "640"); url.searchParams.set("q", "75");
    await probe(`optimizer:${hash(source).slice(0, 12)}`, url, { headers: { Accept: "image/webp,image/*" } }, async (response) => response.ok && response.headers.get("content-type")?.startsWith("image/") ? true : null);
  });
  await probe("api:comments", new URL("/api/comments", config.siteUrl), {}, async (response) => {
    if (!response.ok) return null;
    return JSON.parse(await textWithinLimit(response)).ok === true ? true : null;
  });
  await probe("api:cv", new URL("/api/cv/download", config.siteUrl), {}, async (response) => {
    const location = response.headers.get("location");
    return [302, 303, 307].includes(response.status) && location?.startsWith("https://") ? true : null;
  });
  return { ok: issues.length === 0, checkedAt: new Date().toISOString(), issues: issues.sort((a, b) => a.id.localeCompare(b.id)), checkedImages: Math.min(allowed.length, 100), checkedVideos: Math.min(videos.size, 100), skippedExternalImages };
}

export function dependencyReport(audit) {
  if (!audit || audit.error || !audit.advisories || !audit.metadata?.vulnerabilities) {
    return { ok: false, category: "dependencies", issues: [{ id: "audit:unavailable", message: "Le registre de sécurité n'a pas fourni de résultat exploitable." }] };
  }
  const issues = Object.values(audit.advisories).filter((item) => ["critical", "high"].includes(item.severity)).map((item) => ({
    id: `advisory:${/^[A-Za-z0-9-]+$/.test(item.github_advisory_id) ? item.github_advisory_id : "unknown"}`,
    message: `${item.severity} : ${/^[@A-Za-z0-9/_.-]+$/.test(item.module_name) ? item.module_name : "package"}`,
  }));
  return { ok: issues.length === 0, category: "dependencies", issues };
}

export function notificationFor(previous, report) {
  const fingerprint = report.ok ? null : hash(report.issues.map((issue) => issue.id).sort().join("\n"));
  if (fingerprint === (previous?.fingerprint ?? null)) return null;
  const title = report.ok ? "RÉTABLI" : report.category === "dependencies" ? "ALERTE SÉCURITÉ" : "PANNE";
  const lines = report.issues.slice(0, 12).map((issue) => `${issue.id} : ${issue.message}`);
  return { text: [`Portfolio — ${title}`, report.category === "dependencies" ? "Audit quotidien des dépendances" : "Disponibilité du site et de ses dépendances", ...lines, ...(report.issues.length > 12 ? [`+ ${report.issues.length - 12} autres contrôles en échec`] : [])].join("\n"), state: { version: 1, fingerprint } };
}

function validateTelegram(config) {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(config.telegramToken) || !/^-?\d+$/.test(config.telegramChat)) throw new Error("Configuration Telegram manquante ou invalide.");
}

export async function sendTelegram(config, text, fetchImpl = fetch) {
  validateTelegram(config);
  try {
    const response = await fetchImpl(`https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: config.telegramChat, text: text.slice(0, 3900), link_preview_options: { is_disabled: true } }),
      redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    const payload = JSON.parse(await textWithinLimit(response, 64_000));
    if (!response.ok || payload.ok !== true) throw new Error();
  } catch { throw new Error("Livraison Telegram non confirmée. Vérifier le bot et le chat sans publier leurs secrets."); }
}

async function readState(filename) {
  try {
    const state = JSON.parse(await readFile(filename, "utf8"));
    if (state.version !== 1 || (state.fingerprint !== null && !/^[a-f0-9]{64}$/.test(state.fingerprint))) throw new Error();
    return { version: 1, fingerprint: state.fingerprint };
  } catch { return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run") || process.env.MONITOR_DRY_RUN === "true";
  const testAlert = args.includes("--test-alert");
  const auditIndex = args.indexOf("--audit-file");
  const config = readMonitorConfig(process.env, auditIndex < 0 && !testAlert);
  if (!dryRun) validateTelegram(config);
  if (testAlert) {
    if (dryRun) console.log("Mode sec : aucun message Telegram envoyé.");
    else { await sendTelegram(config, "Portfolio — TEST de réception. La réception de ce message ne valide pas encore les contrôles de panne."); console.log("Message de test accepté par Telegram."); }
    return;
  }
  let report;
  if (auditIndex >= 0) {
    try { report = dependencyReport(JSON.parse(await readFile(args[auditIndex + 1], "utf8"))); }
    catch { report = dependencyReport(null); }
  } else report = await checkPortfolio(config);
  console.log(JSON.stringify(report));
  const filename = resolve(process.env.MONITOR_STATE_FILE || "artifacts/monitor-state/availability.json");
  const previous = await readState(filename);
  const notification = notificationFor(previous, report);
  if (!dryRun) {
    if (notification) await sendTelegram(config, notification.text);
    const state = { ...(notification?.state ?? previous ?? { version: 1, fingerprint: null }), checkedAt: new Date().toISOString() };
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(`${filename}.tmp`, JSON.stringify(state));
    await rename(`${filename}.tmp`, filename);
  }
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error("Moniteur interrompu : vérifier la configuration et la livraison Telegram. Aucun secret n'est affiché."); process.exitCode = 1; });
}
