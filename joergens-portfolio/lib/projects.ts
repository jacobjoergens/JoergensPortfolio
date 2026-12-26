import {
  allComputationalProjects,
  allWoodworkingProjects,
  allResearchProjects,
  allCodingProjects,
} from "contentlayer/generated";

export const categories = [
  { slug: "computational-design", label: "Computational Design" },
  { slug: "woodwork", label: "Woodworking" },
  { slug: "research", label: "Research" },
  { slug: "coding", label: "Coding" },
] as const;

export type CategorySlug = (typeof categories)[number]["slug"];

export interface Project {
  slug: string;
  title: string;
  category: CategorySlug;
  categoryLabel: string;
  href: string;
  images: string[];
  cover?: string;
  year?: string;
  material?: string;
  dimensions?: string;
  description?: string;
  interactive: boolean;
  collaborators: string[];
  collaboratorsOn?: string;
  code: string;
}

type Doc = {
  slugAsParams: string;
  title: string;
  images?: string[];
  cover?: string;
  year?: string;
  material?: string;
  dimensions?: string;
  description?: string;
  interactive?: boolean;
  collaborators?: string[];
  collaboratorsOn?: string;
  body: { code: string };
};

function toProject(doc: Doc, category: CategorySlug): Project {
  const label = categories.find((c) => c.slug === category)!.label;
  const images = doc.images ?? [];
  return {
    slug: doc.slugAsParams,
    title: doc.title,
    category,
    categoryLabel: label,
    href: `/${category}/${doc.slugAsParams}`,
    images,
    cover: doc.cover ?? images[0],
    year: doc.year,
    material: doc.material,
    dimensions: doc.dimensions,
    description: doc.description,
    interactive: Boolean(doc.interactive),
    collaborators: doc.collaborators ?? [],
    collaboratorsOn: doc.collaboratorsOn,
    code: doc.body.code,
  };
}

// Newest first when a year is set; projects without a year keep their
// category order and come after dated ones within the same category.
function byYear(a: Project, b: Project) {
  const ya = a.year ? parseInt(a.year, 10) : -Infinity;
  const yb = b.year ? parseInt(b.year, 10) : -Infinity;
  if (ya !== yb) return yb - ya;
  return 0;
}

function sorted(list: Project[]) {
  return [...list].sort(byYear);
}

export const projects: Project[] = [
  ...sorted(allComputationalProjects.map((d) => toProject(d as Doc, "computational-design"))),
  ...sorted(allWoodworkingProjects.map((d) => toProject(d as Doc, "woodwork"))),
  ...sorted(allResearchProjects.map((d) => toProject(d as Doc, "research"))),
  ...sorted(allCodingProjects.map((d) => toProject(d as Doc, "coding"))),
];

export function getProject(category: CategorySlug, slug: string) {
  return projects.find((p) => p.category === category && p.slug === slug);
}

export function getNeighbours(project: Project) {
  const i = projects.indexOf(project);
  return {
    previous: i > 0 ? projects[i - 1] : undefined,
    next: i < projects.length - 1 ? projects[i + 1] : undefined,
  };
}

export function projectsIn(category?: CategorySlug) {
  return category ? projects.filter((p) => p.category === category) : projects;
}
