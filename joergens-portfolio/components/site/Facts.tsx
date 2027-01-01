import Link from "next/link";
import type { Project } from "@/lib/projects";

export interface Fact {
  label: string;
  value: React.ReactNode;
}

export function projectFacts(project: Project): Fact[] {
  const facts: Fact[] = [
    { label: "Category", value: <Link href={`/${project.category}`}>{project.categoryLabel}</Link> },
  ];
  if (project.collaborators.length) {
    facts.push({
      label: "Collaborators",
      value: (
        <>
          {project.collaborators.map((name) => (
            <span className="facts-line" key={name}>{name}</span>
          ))}
          {project.collaboratorsOn && <span className="facts-note">{project.collaboratorsOn}</span>}
        </>
      ),
    });
  }
  if (project.year) facts.push({ label: "Year", value: project.year });
  if (project.material) facts.push({ label: "Material", value: project.material });
  if (project.dimensions) facts.push({ label: "Dimensions", value: project.dimensions });
  return facts;
}

export default function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="facts">
      {facts.map((f) => (
        <div className="facts-row" key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
