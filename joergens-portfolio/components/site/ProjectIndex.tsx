import Image from "next/image";
import Link from "next/link";
import { categories, projectsIn, type CategorySlug } from "@/lib/projects";

export default function ProjectIndex({ category }: { category?: CategorySlug }) {
  const list = projectsIn(category);

  return (
    <div className="index">
      <nav className="filters" aria-label="Filter by category">
        <Link href="/" aria-current={!category ? "page" : undefined}>
          All
        </Link>
        {categories.map((c) => (
          <Link key={c.slug} href={`/${c.slug}`} aria-current={category === c.slug ? "page" : undefined}>
            {c.label}
          </Link>
        ))}
      </nav>

      <ol className="grid">
        {list.map((p, i) => (
          <li key={p.href}>
            <Link href={p.href} className="card">
              <span className="card-image">
                {p.cover && (
                  <Image
                    src={p.cover}
                    alt=""
                    width={800}
                    height={600}
                    sizes="(max-width: 800px) 50vw, (max-width: 1200px) 33vw, 25vw"
                    priority={i < 4}
                  />
                )}
              </span>
              <span className="card-text">
                <span className="card-title">{p.title}</span>
                <span className="card-meta">
                  {p.categoryLabel}
                  {p.year && `, ${p.year}`}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
