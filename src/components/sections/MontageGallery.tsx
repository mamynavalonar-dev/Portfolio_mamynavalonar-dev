"use client";

import { useState } from "react";
import { ArrowUpRight, Expand, Film, Image as ImageIcon, Play, X } from "lucide-react";
import ResponsiveImage from "@/components/ui/ResponsiveImage";
import useDialogFocus from "@/hooks/useDialogFocus";
import { PORTFOLIO_CARD_IMAGE_SIZES } from "@/lib/imageSizes";
import type { Montage } from "@/lib/montages";

export function MontageViewer({ item, standalone = false }: { item: Montage; standalone?: boolean }) {
  const [failed, setFailed] = useState(false);
  const Heading = standalone ? "h1" : "h3";
  const mediaClass = "mx-auto max-h-[62dvh] w-auto max-w-full rounded-2xl object-contain";
  return (
    <div className="mx-auto w-full max-w-5xl">
      {item.live_url ? (
        failed ? <p role="alert" className="py-10 text-center text-amber-100">
          Lecture indisponible. <a href={item.live_url} target="_blank" rel="noopener noreferrer" className="underline">Ouvrir la vidéo</a>
        </p> : <video className={mediaClass} src={item.live_url} poster={item.image_url}
          aria-label={item.title} controls playsInline preload="metadata" onError={() => setFailed(true)} />
      ) : <ResponsiveImage src={item.image_url} alt={item.title} width={1920} height={1440} sizes="90vw" className={mediaClass} />}
      <div className="mt-5 flex items-start justify-between gap-5">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="mb-1 text-xs font-medium uppercase tracking-widest text-violet-300">{item.live_url ? "Vidéo" : "Création visuelle"}</p>
          <Heading className="text-xl font-semibold sm:text-2xl">{item.title}</Heading>
          {item.description && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/75">{item.description}</p>}
        </div>
        {!standalone && <a href={`/portfolio/${item.id}`} className="flex shrink-0 items-center gap-2 rounded-full border border-white/20 p-3 text-sm hover:bg-white/10" aria-label="Ouvrir la page de la réalisation">
          <span className="hidden sm:inline">Voir la page</span><ArrowUpRight size={18} />
        </a>}
      </div>
    </div>
  );
}

export default function MontageGallery({ items }: { items: Montage[] }) {
  const [selected, setSelected] = useState<Montage | null>(null);
  const dialog = useDialogFocus(!!selected, () => setSelected(null));
  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => {
          const Icon = item.live_url ? Film : ImageIcon;
          const Action = item.live_url ? Play : Expand;
          return (
            <button key={item.id} type="button" aria-haspopup="dialog"
              aria-label={`${item.live_url ? "Voir la vidéo" : "Agrandir la photo"} « ${item.title} »`}
              onClick={() => setSelected(item)}
              className="group relative isolate aspect-[4/3] overflow-hidden rounded-[26px] border border-white/10 bg-white/5 text-left focus-visible:ring-2 focus-visible:ring-violet-200">
              <ResponsiveImage src={item.image_url} alt="" loading="lazy" sizes={PORTFOLIO_CARD_IMAGE_SIZES}
                className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/95 via-transparent to-transparent" />
              <span className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-xs backdrop-blur-md">
                <Icon size={15} aria-hidden="true" /> {item.live_url ? "Vidéo" : "Image"}
              </span>
              <span className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-4">
                <span className="line-clamp-2 text-lg font-semibold [overflow-wrap:anywhere]">{item.title}</span>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-black transition-colors group-hover:bg-violet-200">
                  <Action size={18} fill={item.live_url ? "currentColor" : "none"} aria-hidden="true" />
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={selected.title}
          className="fixed inset-0 z-[999] flex flex-col overflow-y-auto bg-black/95 px-5 pb-10 pt-20 text-white backdrop-blur-xl sm:px-10">
          <button type="button" onClick={() => setSelected(null)} aria-label="Fermer la réalisation"
            className="fixed right-5 top-5 z-10 grid h-11 w-11 place-items-center rounded-full bg-zinc-800 hover:bg-zinc-700"><X size={20} /></button>
          <div className="my-auto"><MontageViewer item={selected} /></div>
        </div>
      )}
    </>
  );
}
