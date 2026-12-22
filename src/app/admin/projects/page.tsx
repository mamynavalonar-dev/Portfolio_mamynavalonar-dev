"use client";

import useAdminCachedState from "@/hooks/useAdminCachedState";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import AddProjectModal from "./AddProjectModal";
import { supabase } from "@/lib/supabase";
import { Project } from "@/types";
import { normalizeProject } from "@/lib/projectFields";
import { isMontage } from "@/lib/montages";
import ResponsiveImage from "@/components/ui/ResponsiveImage";

export default function ProjectsPage() {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [projects, setProjects, hasSnapshot] = useAdminCachedState<Project[]>("projects", []);
  const [loading, setLoading] = useState(() => !hasSnapshot());
  const [readError, setReadError] = useState("");
  const readVersion = useRef(0);

  const fetchProjects = useCallback(async () => {
    const version = ++readVersion.current;
    try {
    const { data, error } = await supabase
      .from("projects")
      .select("*");

    if (error) throw error;
    if (version !== readVersion.current) return;
    if (data) {
      setReadError("");
      const sortedProjects = data.map((project) => normalizeProject(project)).sort(
        (a, b) =>
          new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime()
      );

      setProjects(sortedProjects.filter((project) => !isMontage(project)));
    }

    } catch { if (version === readVersion.current) setReadError("Lecture indisponible. Les projets déjà chargés sont conservés."); }
    finally { if (version === readVersion.current) setLoading(false); }
  
  }, [setProjects]);

useEffect(() => {
    const timer = setTimeout(() => {
      void fetchProjects();
    }, 0);

    const channel = supabase
      .channel("projects-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
        },
        () => {
          fetchProjects();
        }
      )
      .subscribe();

    return () => {
      clearTimeout(timer);
      readVersion.current += 1;
      supabase.removeChannel(channel);
    };
  }, [fetchProjects]);


  const handleAdd = (newProject: Project) => {
    readVersion.current += 1;
    setLoading(false);
    setProjects((prev) => {
      const updated = [...prev.filter((item) => item.id !== newProject.id), newProject];

      return updated.sort(
        (a, b) =>
          new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime()
      );
    });
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white overflow-hidden">

      {/* MAIN */}
      <main className="lg:ml-[250px] pt-[100px] lg:pt-0 min-h-screen flex flex-col">
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8">
          {/* HEADER */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5 mb-8">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">
                Projets
              </h1>

              <p className="text-white/40 text-sm mt-1">
                Gérez les projets de votre portfolio
              </p>
            </div>

            <button
              onClick={() => setOpen(true)}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3 bg-white text-black rounded-xl hover:scale-[1.02] transition"
            >
              <Plus size={16} />
              Ajouter un projet
            </button>
          </div>

          {readError && <p role="alert" className="mb-4 text-sm text-amber-200">{readError} <button type="button" onClick={() => void fetchProjects()} className="underline">Réessayer</button></p>}
          {/* GRID */}
          {loading ? (
            <div className="text-white/40 text-sm">
              Chargement des projets...
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] h-[240px] flex items-center justify-center text-white/35">
              Aucun projet trouvé
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 lg:gap-5 pb-6">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="border border-white/10 bg-white/[0.03] rounded-2xl p-3 lg:p-4 hover:border-white/25 hover:-translate-y-1 transition-all duration-300 flex flex-col"
                >
                  {/* IMAGE */}
                  <div className="w-full h-[150px] sm:h-[160px] lg:h-[140px] rounded-xl overflow-hidden bg-white/[0.03] mb-3">
                    {project.image_url ? (
                      <ResponsiveImage
                        src={project.image_url}
                        alt={`Aperçu du projet ${project.title}`}
                        loading="lazy"
                        className="w-full h-full object-cover hover:scale-105 transition duration-500"
                      />
                    ) : (
                      <div className="w-full h-full bg-white/[0.03]" />
                    )}
                  </div>

                  {/* TITLE */}
                  <h2 className="font-semibold text-[14px] mb-1.5 line-clamp-1">
                    {project.title}
                  </h2>

                  {/* DESCRIPTION */}
                  <p className="text-[12px] text-white/50 line-clamp-2 mb-3 leading-relaxed min-h-[34px]">
                    {project.description}
                  </p>

                  {/* FOOTER */}
                  <div className="flex items-center justify-between mt-auto gap-3 flex-wrap">
                    <span className="text-[10px] text-white/30">
                      {project.created_at
                        ? new Date(
                            project.created_at
                          ).toLocaleDateString()
                        : "Aucune date"}
                    </span>

                    <button
                      onClick={() =>
                        router.push(
                          `/admin/projects/${project.id}`
                        )
                      }
                      className="px-3 py-1.5 rounded-xl border border-white/10 hover:bg-white hover:text-black transition text-[12px]"
                    >
                      Détails
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* MODAL */}
      <AddProjectModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onAdd={handleAdd}
      />
    </div>
  );
}
