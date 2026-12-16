"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const RESUME = "/Joergens Resume 2025.pdf";

export default function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const onAbout = pathname.startsWith("/about");
  return (
    <header className="site-header">
      <Link href="/" className="site-name">
        Jacob Joergens
      </Link>
      <nav className="site-nav" aria-label="Main">
        <Link href="/" aria-current={!onAbout ? "page" : undefined}>
          Projects
        </Link>
        <Link href="/about" aria-current={onAbout ? "page" : undefined}>
          About
        </Link>
        <a href={encodeURI(RESUME)} target="_blank" rel="noreferrer">
          Resume
        </a>
      </nav>
    </header>
  );
}
