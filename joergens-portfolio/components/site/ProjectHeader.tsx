import Link from "next/link";
import type { Project } from "@/lib/projects";

interface Props {
  title: string;
  previous?: Project;
  next?: Project;
}

// Title bar of a project page: previous project, title, next project.
export default function ProjectHeader({ title, previous, next }: Props) {
  return (
    <div className="project-bar">
      {previous ? (
        <Link href={previous.href} className="project-bar-arrow" title={previous.title} aria-label={`Previous: ${previous.title}`}>
          ←
        </Link>
      ) : (
        <span className="project-bar-arrow" aria-hidden />
      )}
      <h1 className="project-title">{title}</h1>
      {next ? (
        <Link href={next.href} className="project-bar-arrow" title={next.title} aria-label={`Next: ${next.title}`}>
          →
        </Link>
      ) : (
        <span className="project-bar-arrow" aria-hidden />
      )}
    </div>
  );
}
