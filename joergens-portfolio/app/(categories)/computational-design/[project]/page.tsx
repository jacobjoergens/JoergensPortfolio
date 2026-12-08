import ProjectPage from "@/components/site/ProjectPage";
import { getProject, projectsIn } from "@/lib/projects";

export const dynamicParams = false;

export function generateStaticParams() {
  return projectsIn("computational-design").filter((p) => !p.interactive).map((p) => ({ project: p.slug }));
}

export function generateMetadata({ params }: { params: { project: string } }) {
  const project = getProject("computational-design", params.project);
  return { title: project ? `${project.title} · Jacob Joergens` : "Jacob Joergens" };
}

export default function Page({ params }: { params: { project: string } }) {
  return <ProjectPage category="computational-design" slug={params.project} />;
}
