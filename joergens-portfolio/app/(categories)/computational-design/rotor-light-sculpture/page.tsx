import { notFound } from "next/navigation";
import { Mdx } from "@/components/mdx-components";
import Facts, { projectFacts } from "@/components/site/Facts";
import Gallery from "@/components/site/Gallery";
import ProjectHeader from "@/components/site/ProjectHeader";
import ProjectNav from "@/components/site/ProjectNav";
import { sized } from "@/lib/images";
import { getNeighbours, getProject } from "@/lib/projects";
import RotorSculpture from "./RotorSculpture";
import styles from "styles/pages/rotor.module.css";

export const metadata = { title: "Rotor Light Sculpture · Jacob Joergens" };

export default function Page() {
  const project = getProject("computational-design", "rotor-light-sculpture");
  if (!project) notFound();
  const { previous, next } = getNeighbours(project);

  return (
    <article className="project">
      <ProjectHeader title={project.title} previous={previous} next={next} />
      <RotorSculpture />
      <div className="project-body">
        <Facts facts={projectFacts(project)} />
        <div className="prose">
          <Mdx code={project.code} />
        </div>
      </div>
      <div className={styles.images}>
        <Gallery images={project.images.map(sized)} title={project.title} />
      </div>
      <ProjectNav previous={previous} next={next} />
    </article>
  );
}
