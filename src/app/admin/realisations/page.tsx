"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Images, ImagePlus, Pencil, Plus, Trash2, Upload } from "lucide-react";
import ResponsiveImage from "@/components/ui/ResponsiveImage";
import { fetchProjects } from "@/lib/portfolioService";
import { isMontage, type Montage } from "@/lib/montages";
import { prepareCreation } from "@/lib/creationImport";
import { montageRequest, uploadMontage } from "@/lib/montageUpload";

type Result = { project: Montage | null; cleanupFailed: boolean };
const inputClass = "mt-2 block w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-white focus:border-violet-300 focus:outline-none";
const panel = "min-w-0 rounded-3xl border border-white/10 bg-white/[0.035] p-5 sm:p-6";

export default function AdminRealisations() {
  const [items, setItems] = useState<Montage[]>([]);
  const [editing, setEditing] = useState<Montage | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const draftId = useRef<string | null>(null);
  const uploaded = useRef<string | undefined>(undefined);
  const titleField = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++version.current;
    setLoading(true);
    try {
      const rows = await fetchProjects();
      if (ticket !== version.current) return;
      setItems(rows.filter(isMontage).reverse());
      setReadError(false);
    } catch {
      if (ticket === version.current) setReadError(true);
    } finally {
      if (ticket === version.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function clearFile() {
    setError("");
    setNotice("");
    setNote("");
    setFile(null);
    setPreview("");
    uploaded.current = undefined;
  }

  async function chooseFile(selected: File) {
    if (lock.current) return;
    lock.current = true;
    clearFile();
    setBusy("Préparation de l’aperçu…");
    try {
      const prepared = await prepareCreation(selected);
      if (!editing && !title.trim()) {
        setTitle(selected.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 120));
      }
      setFile(prepared.file);
      setNote(prepared.note);
      setPreview(URL.createObjectURL(prepared.file));
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  function edit(item: Montage | null) {
    setEditing(item);
    draftId.current = item?.id ?? null;
    setTitle(item?.title ?? "");
    setDescription(item?.description ?? "");
    clearFile();
    requestAnimationFrame(() => titleField.current?.focus());
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (!title.trim()) return setError("Donnez un titre à votre réalisation.");
    if (!editing && !file) return setError("Ajoutez une photo ou une vidéo.");
    lock.current = true;
    setError("");
    setNotice("");
    try {
      const id = draftId.current ??= crypto.randomUUID();
      if (file && !uploaded.current) uploaded.current = await uploadMontage(id, file, setBusy);
      setBusy("Publication…");
      const { project, cleanupFailed } = await montageRequest<Result>("PUT", {
        id, updatedAt: editing?.updated_at, title, description, filename: uploaded.current,
      });
      if (!project) throw new Error("Publication non confirmée. Vérifiez la liste.");
      version.current++;
      setItems((rows) => [project, ...rows.filter((row) => row.id !== project.id)]
        .sort((a, b) => b.created_at.localeCompare(a.created_at)));
      edit(null);
      setNotice(cleanupFailed ? "Réalisation publiée. L’ancien fichier reste dans le stockage." : "Réalisation publiée dans Portfolio → Réalisations.");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Enregistrement non confirmé. Vérifiez la liste.");
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  async function remove(item: Montage) {
    if (lock.current || !window.confirm(`Supprimer « ${item.title} » du portfolio et effacer ses fichiers ?`)) return;
    lock.current = true;
    setError("");
    setNotice("");
    setBusy("Suppression…");
    try {
      const { cleanupFailed } = await montageRequest<Result>("DELETE", { id: item.id, updatedAt: item.updated_at });
      version.current++;
      setItems((rows) => rows.filter((row) => row.id !== item.id));
      if (editing?.id === item.id) edit(null);
      setNotice(cleanupFailed ? "Réalisation retirée. Vérifiez ses fichiers dans le stockage." : "Réalisation supprimée.");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Suppression non confirmée.");
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  const video = file ? file.type.startsWith("video/") : Boolean(editing?.live_url);
  const source = preview || editing?.live_url || editing?.image_url;
  const disabled = Boolean(busy) || loading;
  return (
    <main className="min-h-screen bg-[#0a0a0a] px-4 pb-12 pt-24 text-white sm:px-8 lg:ml-[250px] lg:pt-8">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-3xl font-bold">Réalisations</h1>
        <p className="mb-7 mt-2 max-w-2xl text-sm leading-relaxed text-white/65">Importez une création Photoshop, Premiere Pro, Figma ou Canva. Vérifiez l’aperçu puis publiez-la dans Portfolio → Réalisations.</p>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <form onSubmit={save} className={panel}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{editing ? "Modifier la réalisation" : "Nouvelle réalisation"}</h2>
              {editing && <button type="button" disabled={disabled} onClick={() => edit(null)} className="flex items-center gap-1 text-sm text-white/70"><Plus size={16}/> Nouvelle</button>}
            </div>
            <fieldset disabled={disabled} className="min-w-0 space-y-4 disabled:opacity-70">
              {source && <div className="overflow-hidden rounded-xl bg-black">
                {video ? <video key={source} src={source} controls playsInline preload="metadata" aria-label="Aperçu de la vidéo" className="max-h-64 w-full" />
                  : <ResponsiveImage src={source} alt="Aperçu de la photo" className="max-h-64 w-full object-contain" />}
              </div>}
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-violet-300/40 bg-violet-300/5 p-5 text-center focus-within:ring-2 focus-within:ring-violet-300">
                <ImagePlus className="text-violet-300" aria-hidden="true" />
                <span className="text-sm font-semibold">{source ? "Remplacer le fichier" : "Importer une image ou une vidéo"}</span>
                <span className="text-xs leading-5 text-white/60">Images, vidéos, PSD, FIG et PDF<br/>50 Mio par import · 128 Mio pour un PSD</span>
                <input type="file" className="sr-only" accept="image/*,video/*,.psd,.fig,.pdf,.svg,.avif,.mkv,.mov,.m4v,.ogv,.webm,.mp4"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    if (selected) void chooseFile(selected);
                    event.target.value = "";
                  }} />
              </label>
              {file && <p className="flex gap-3 text-xs text-white/70">
                <span className="truncate">{file.name}</span>
                <button className="ml-auto underline" type="button" onClick={clearFile}>Retirer</button>
              </p>}
              {note && <p className="text-sm text-violet-200">{note}</p>}
              <details className="text-xs leading-5 text-white/60">
                <summary className="cursor-pointer text-white/80">Quels formats utiliser ?</summary>
                <p className="mt-2">Images JPG, PNG, WebP, GIF, SVG, AVIF et autres images lisibles par ce navigateur. L’image publiée doit tenir dans 10 Mio.</p>
                <p className="mt-2">Pour Photoshop, Figma ou un PDF, vérifiez l’aperçu avant de publier. Il correspond à l’image aplatie, à la miniature ou à la première page.</p>
                <p className="mt-2">Vidéos MP4, WebM, MOV, M4V, OGV ou MKV selon les codecs du navigateur. Dans Premiere Pro ou Canva, privilégiez un export MP4 pour les mobiles.</p>
              </details>
              <label className="block text-sm">Titre
                <input ref={titleField} className={inputClass} required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="block text-sm">Description <span className="text-white/50">(facultative)</span>
                <textarea className={inputClass} rows={2} maxLength={1200} value={description} onChange={(e) => setDescription(e.target.value)} />
              </label>
              <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black hover:bg-violet-100">
                <Upload size={16} />{editing ? "Enregistrer les modifications" : "Publier"}
              </button>
            </fieldset>
            <p role="status" className="mt-3 text-sm text-violet-200">{busy || notice}</p>
            {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
          </form>
          <section className={panel}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Réalisations publiées ({items.length})</h2>
              <button disabled={disabled} onClick={() => void refresh()} type="button" className="py-2 text-sm text-white/70 underline">Actualiser</button>
            </div>
            {loading ? <p role="status">Chargement…</p> : readError ? <p role="alert" className="text-amber-200">Lecture indisponible. Actualisez la liste.</p> :
              items.length === 0 && <div className="py-12 text-center text-sm text-white/60">
                <Images className="mx-auto mb-4" size={30} />Aucune réalisation publiée.
              </div>}
            <ul className="divide-y divide-white/10">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-4">
                  <ResponsiveImage src={item.image_url} sizes="72px" alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover sm:w-24" />
                  <div className="min-w-0 flex-1">
                    <a href={`/portfolio/${item.id}`} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">{item.title}</a>
                    <span className="text-xs text-white/60">{item.live_url ? "Vidéo" : "Image"}</span>
                  </div>
                  <div className="flex">
                    <button type="button" disabled={disabled} onClick={() => edit(item)} aria-label={`Modifier ${item.title}`} className="rounded-xl p-3 hover:bg-white/10"><Pencil size={17} /></button>
                    <button type="button" disabled={disabled} onClick={() => void remove(item)} aria-label={`Supprimer ${item.title}`} className="rounded-xl p-3 text-rose-300 hover:bg-rose-300/10"><Trash2 size={17} /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
