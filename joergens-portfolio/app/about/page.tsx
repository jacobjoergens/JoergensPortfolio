import Image from "next/image";
import Facts from "@/components/site/Facts";

export const metadata = { title: "About · Jacob Joergens" };

const RESUME = "/Joergens Resume 2025.pdf";

export default function About() {
  return (
    <article className="about">
      <div className="about-photo">
        <Image src="/images/me.jpg" alt="Jacob Joergens" width={2268} height={3036} sizes="(max-width: 800px) 100vw, 33vw" priority />
      </div>
      <div className="about-text">
        <p className="lede">
          I am a computational designer, coder, physicist, and woodworker based in New York City.
        </p>
        <Facts
          facts={[
            {
              label: "Resume",
              value: (
                <a href={encodeURI(RESUME)} target="_blank" rel="noreferrer">
                  PDF
                </a>
              ),
            },
          ]}
        />
      </div>
    </article>
  );
}
