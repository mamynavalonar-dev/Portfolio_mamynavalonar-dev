"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ChevronDown, ChevronUp } from "lucide-react";
import type usePortfolio from "@/hooks/usePortfolio";
import useDialogFocus from "@/hooks/useDialogFocus";
import PortfolioCard from "./PortfolioCard";
import PortfolioModal from "./PortfolioModal";
import MontageGallery from "./MontageGallery";
import { isMontage } from "@/lib/montages";
import { Project } from "@/types";
import { PORTFOLIO_CARD_IMAGE_SIZES } from "@/lib/imageSizes";
import ResponsiveImage from "@/components/ui/ResponsiveImage";

const smoothEase: [number, number, number, number] = [0.22, 1, 0.36, 1];
const tabs = { projects: "Projets", montages: "Réalisations", certificates: "Certificats", techstack: "Technologies" };

export default function PortfolioShowcase({
  portfolio,
}: {
  portfolio: ReturnType<typeof usePortfolio>;
}) {
  const { projects: allProjects, certificates, techStacks, loading, error, reload } = portfolio;
  const projects = useMemo(() => allProjects.filter((item) => !isMontage(item)), [allProjects]);
  const montages = useMemo(() => allProjects.filter(isMontage).reverse(), [allProjects]);

  const [activeTab, setActiveTab] = useState("projects");

  const [previewOpen, setPreviewOpen] = useState(false);

  const [previewImage, setPreviewImage] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const previewRef = useDialogFocus(previewOpen, () => setPreviewOpen(false));

  const [showAllProjects, setShowAllProjects] = useState(false);

  const [activeProject, setActiveProject] = useState<Project | null>(null);

  const displayedProjects = useMemo(() => showAllProjects ? projects : projects.slice(0, 3), [showAllProjects, projects]);

  return (
    <>
      {/* PROJECT DETAILS MODAL */}
      <PortfolioModal
        project={activeProject}
        onClose={() => setActiveProject(null)}
      />

      {/* PREVIEW (certificates) */}
      <AnimatePresence>
        {previewOpen && (
          <motion.div
            ref={previewRef}
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[999] bg-black/90 backdrop-blur-md flex items-center justify-center px-6"
            role="dialog"
            aria-modal="true"
            aria-label={`Aperçu du certificat : ${previewTitle}`}
          >
            <button
              type="button"
              aria-label="Fermer l'aperçu"
              onClick={() => setPreviewOpen(false)}
              className="absolute top-6 right-6 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
            >
              <X size={18} />
            </button>

            <motion.div
              initial={{
                scale: 0.92,
                opacity: 0,
              }}
              animate={{
                scale: 1,
                opacity: 1,
              }}
              exit={{
                scale: 0.92,
                opacity: 0,
              }}
              transition={{ duration: 0.18 }}
              className="max-w-[88vw] max-h-[88vh]"
            >
              <ResponsiveImage src={previewImage} alt={`Certificat : ${previewTitle}`} sizes="88vw" width={1600} height={1200} className="max-w-[88vw] max-h-[88vh] w-auto h-auto rounded-3xl object-contain" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <section
        id="portfolio"
        className="w-full max-w-[1450px] mx-auto px-8 md:px-12 lg:px-20 pt-24 pb-24 text-white"
      >
        {/* HEADER */}
        <motion.div
          initial={false}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="text-center mb-8"
        >
          <h2 className="text-3xl md:text-5xl font-bold mb-3">
            Vitrine de projets
          </h2>

          <p className="text-white/70 max-w-2xl mx-auto text-sm md:text-base">
            Découvrez mes projets de développement Full Stack, mes créations graphiques,
            mes vidéos et les technologies que j’utilise.
          </p>
        </motion.div>

        {/* TAB */}
        <div className="flex justify-center mb-10">
          <div role="group" aria-label="Catégories du portfolio" className="grid w-full max-w-3xl grid-cols-2 gap-1 rounded-3xl border border-white/10 bg-white/5 p-2 sm:grid-cols-4 sm:gap-2 sm:rounded-full">
            {Object.entries(tabs).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                aria-pressed={activeTab === tab}
                aria-controls="portfolio-results"
                onClick={() => {
                  setActiveTab(tab);

                  if (tab !== "projects") {
                    setShowAllProjects(false);
                  }
                }}
                className={`min-h-11 min-w-0 rounded-full py-3 text-xs sm:text-sm transition-colors duration-300 ${
                  activeTab === tab
                    ? "bg-white/15 text-white"
                    : "text-white/70 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-amber-300/25 bg-amber-300/5 p-4 text-sm text-amber-100">
            <p role="status">{error}</p>
            <button type="button" onClick={() => void reload()} disabled={loading} className="mt-3 rounded-lg border border-white/25 px-4 py-2 disabled:opacity-60">
              {loading ? "Chargement…" : "Réessayer"}
            </button>
          </div>
        )}
        {loading && <p role="status" className="mb-6 text-center text-white/70">Chargement du portfolio…</p>}
        {!loading && !error && (
          (activeTab === "projects" && projects.length === 0) ||
          (activeTab === "montages" && montages.length === 0) ||
          (activeTab === "certificates" && certificates.length === 0) ||
          (activeTab === "techstack" && techStacks.length === 0)
        ) && <p role="status" className="mb-6 text-center text-white/70">Aucun élément publié dans cette catégorie pour le moment.</p>}

        <AnimatePresence mode="wait">
          <motion.div
            id="portfolio-results"
            aria-busy={loading}
            key={activeTab}
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === "montages" && !loading && <MontageGallery items={montages} />}
            {/* PROJECTS */}
            {activeTab === "projects" && (
              <div className="space-y-8">
                <motion.div
                  layout
                  layoutDependency={displayedProjects}
                  transition={{
                    layout: {
                      duration: 0.25,
                      ease: smoothEase,
                    },
                  }}
                  className="grid md:grid-cols-2 xl:grid-cols-3 gap-6 px-1"
                >
                  <AnimatePresence mode="popLayout">
                    {!loading &&
                      displayedProjects.map((item, i) => (
                        <motion.div
                          key={item.id}
                          layout
                          layoutDependency={displayedProjects}
                          initial={false}
                          animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                          }}
                          exit={{
                            opacity: 0,
                            y: -30,
                            scale: 0.95,
                          }}
                          transition={{
                            duration: 0.22,
                            delay: i * 0.04,
                            ease: smoothEase,
                          }}
                        >
                          <PortfolioCard
                            index={i}
                            title={item.title}
                            description={item.description}
                            image={item.image_url}
                            live_url={item.live_url}
                            id={item.id}
                            onDetailsClick={() => setActiveProject(item)}
                          />
                        </motion.div>
                      ))}
                  </AnimatePresence>
                </motion.div>

                {/* SEE MORE / LESS */}
                {!loading && projects.length > 3 && (
                  <motion.div
                    layout
                    layoutDependency={showAllProjects}
                    transition={{
                      duration: 0.22,
                      ease: smoothEase,
                    }}
                    className="flex justify-center"
                  >
                    <motion.button
                      layout
                      layoutDependency={showAllProjects}
                      whileHover={{
                        scale: 1.04,
                      }}
                      whileTap={{
                        scale: 0.97,
                      }}
                      onClick={() => setShowAllProjects(!showAllProjects)}
                      className="px-6 py-3 rounded-full border border-white/10 bg-white/[0.05] text-sm text-white/75 hover:text-white transition flex items-center gap-2"
                    >
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={showAllProjects ? "less" : "more"}
                          initial={false}
                          animate={{
                            opacity: 1,
                            y: 0,
                          }}
                          exit={{
                            opacity: 0,
                            y: -8,
                          }}
                          transition={{
                            duration: 0.25,
                          }}
                          className="flex items-center gap-2"
                        >
                          {showAllProjects ? (
                            <>
                              <ChevronUp size={16} />
                              Voir moins
                            </>
                          ) : (
                            <>
                              <ChevronDown size={16} />
                              Voir plus
                            </>
                          )}
                        </motion.div>
                      </AnimatePresence>
                    </motion.button>
                  </motion.div>
                )}
              </div>
            )}

            {/* CERTIFICATES */}
            {activeTab === "certificates" && (
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6 px-1">
                {!loading &&
                  certificates.map((item, i) => (
                    <motion.button
                      key={item.id}
                      type="button"
                      aria-label={`Agrandir le certificat : ${item.title}`}
                      initial={false}
                      whileInView={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                      }}
                      transition={{
                        duration: 0.22,
                        delay: i * 0.04,
                      }}
                      whileHover={{ y: -4 }}
                      onClick={() => {
                        setPreviewImage(item.image_url);
                        setPreviewTitle(item.title);
                        setPreviewOpen(true);
                      }}
                      className="group cursor-pointer rounded-[26px] border border-white/10 bg-white/5 p-4"
                    >
                      <div className="rounded-2xl overflow-hidden border border-white/10 h-56">
                        <ResponsiveImage
                          sizes={PORTFOLIO_CARD_IMAGE_SIZES}
                          src={item.image_url}
                          alt={`Certificat : ${item.title}`}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                      </div>

                      <span className="block mt-4 text-[15px] font-semibold text-center text-white/90">
                        {item.title}
                      </span>
                    </motion.button>
                  ))}
              </div>
            )}

            {/* TECH STACK */}
            {activeTab === "techstack" && (
              <div className="min-h-[360px] flex justify-center">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5 max-w-5xl w-full">
                  {!loading &&
                    techStacks?.map((item, index) => (
                      <motion.div
                        key={item.id}
                        initial={false}
                        whileInView={{
                          opacity: 1,
                          scale: 1,
                          y: 0,
                        }}
                        transition={{
                          duration: 0.2,
                          delay: index * 0.04,
                        }}
                        whileHover={{
                          y: -5,
                          scale: 1.04,
                        }}
                        className="group min-w-0 w-full max-w-[150px] rounded-[24px] border border-white/10 bg-white/[0.04] flex flex-col items-center justify-center gap-3 min-h-[125px] mx-auto"
                      >
                        <div className="relative flex items-center justify-center">
                          <div className="absolute w-[70px] h-[70px] rounded-full bg-white/20 blur-2xl opacity-0 group-hover:opacity-100 transition duration-500" />

                          {item.logo_url ? (
                            <ResponsiveImage
                              sizes="56px"
                              width={112}
                              height={112}
                              src={item.logo_url}
                              alt={item.name}
                              className="relative z-10 w-[56px] h-[56px] rounded-xl bg-[#f5f5f5] p-1.5 object-contain"
                            />
                          ) : (
                            <div className="relative z-10 w-[56px] h-[56px] rounded-2xl bg-white/10" />
                          )}
                        </div>

                        <p className="text-[11px] text-white/80 text-center leading-tight px-2 line-clamp-1">
                          {item.name}
                        </p>
                      </motion.div>
                    ))}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </section>
    </>
  );
}
