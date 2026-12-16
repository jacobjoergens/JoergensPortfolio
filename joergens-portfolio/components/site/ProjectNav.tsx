import Link from "next/link";
import type { Project } from "@/lib/projects";

export default function ProjectNav({ previous, next }: { previous?: Project; next?: Project }) {
  return (
    <nav className="project-nav" aria-label="More projects">
      <div>
        {previous && (
          <Link href={previous.href}>
            <span className="muted">Previous</span> {previous.title}
          </Link>
        )}
      </div>
      <div className="project-nav-next">
        {next && (
          <Link href={next.href}>
            <span className="muted">Next</span> {next.title}
          </Link>
        )}
      </div>
    </nav>
  );
}
