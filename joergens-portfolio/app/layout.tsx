import "./globals.css";
import { Schibsted_Grotesk } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";

const grotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  display: "swap",
});

export const metadata = {
  title: "Jacob Joergens",
  description: "Personal Website",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.0/dist/katex.min.css" />
      </head>
      <body className={grotesk.className}>
        <SiteHeader />
        <main className="site-main">{children}</main>
        <SiteFooter />
        <Analytics />
      </body>
    </html>
  );
}
