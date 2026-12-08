import Image from "next/image";
import Link from "next/link";
import { categories, projectsIn, type CategorySlug } from "@/lib/projects";

export default function ProjectIndex({ category }: { category?: CategorySlug }) {
  const list = projectsIn(category);
  const showYear = list.some((p) => p.year);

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
        <span className="filters-count muted">{list.length}</span>
      </nav>

      <ol className={`index-list${showYear ? " with-year" : ""}`}>
        <li className="index-head muted" aria-hidden>
          <span />
          <span>Project</span>
          <span>Category</span>
          {showYear && <span>Year</span>}
        </li>
        {list.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="index-row">
              <span className="index-thumb">
                {p.cover && <Image src={p.cover} alt="" width={160} height={120} sizes="96px" />}
              </span>
              <span className="index-title">{p.title}</span>
              <span className="index-cat">{p.categoryLabel}</span>
              {showYear && <span className="index-year">{p.year}</span>}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
