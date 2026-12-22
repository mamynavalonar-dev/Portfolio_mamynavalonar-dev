import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProjectDetailClient from "@/app/portfolio/[id]/ProjectDetailClient";
import { fetchPublicProject } from "@/lib/publicPortfolio";
import { isMontage } from "@/lib/montages";
import { MontageViewer } from "@/components/sections/MontageGallery";
import Link from "next/link";

export const revalidate = 300;

type ProjectPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { id } = await params;
  const project = await fetchPublicProject(id);

  if (!project) return { title: "Projet introuvable", robots: { index: false } };

  const description = project.description.slice(0, 160);

  return {
    title: project.title,
    description,
    alternates: { canonical: `/portfolio/${project.id}` },
    openGraph: {
      type: "article",
      title: project.title,
      description,
      url: `/portfolio/${project.id}`,
      images: project.image_url ? [{ url: project.image_url }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: project.title,
      description,
      images: project.image_url ? [project.image_url] : ["/opengraph-image"],
    },
  };
}

export default async function PortfolioDetailPage({ params }: ProjectPageProps) {
  const { id } = await params;
  const project = await fetchPublicProject(id);

  if (!project) notFound();
  if (isMontage(project)) {
    return (
      <main className="min-h-screen bg-[#09090b] px-5 py-10 text-white">
        <div className="mx-auto mb-8 max-w-5xl">
          <Link href="/#portfolio" className="text-sm text-white/75 hover:text-white">← Retour au portfolio</Link>
        </div>
        <MontageViewer item={project} standalone />
      </main>
    );
  }
  return <ProjectDetailClient initialProject={project} />;
}
