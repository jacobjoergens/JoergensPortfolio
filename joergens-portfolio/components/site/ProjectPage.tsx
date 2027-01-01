import { notFound } from "next/navigation";
import { getNeighbours, getProject, type CategorySlug } from "@/lib/projects";
import { sized } from "@/lib/images";
import { Mdx } from "@/components/mdx-components";
import ProjectHeader from "./ProjectHeader";
import ProjectNav from "./ProjectNav";
import Gallery from "./Gallery";
import Facts, { projectFacts } from "./Facts";

// Page template for every project that is images plus text. `lead` goes above
// the gallery, for projects that also have an interactive model.
export default function ProjectPage({
  category,
  slug,
  lead,
}: {
  category: CategorySlug;
  slug: string;
  lead?: React.ReactNode;
}) {
  const project = getProject(category, slug);
  if (!project) notFound();
  const { previous, next } = getNeighbours(project);

  return (
    <article className="project">
      <ProjectHeader title={project.title} previous={previous} next={next} />
      {lead}
      <Gallery images={project.images.map(sized)} title={project.title} />
      <div className="project-body">
        <Facts facts={projectFacts(project)} />
        <div className="prose">
          {project.description && <p>{project.description}</p>}
          <Mdx code={project.code} />
        </div>
      </div>
      <ProjectNav previous={previous} next={next} />
    </article>
  );
}
