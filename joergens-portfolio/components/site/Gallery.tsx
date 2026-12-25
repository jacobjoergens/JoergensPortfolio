"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

export interface GalleryImage {
  src: string;
  width: number;
  height: number;
}

// Very wide images and animations shrink on phones instead of being cropped.
const shrinks = (img: GalleryImage) => img.width / img.height > 1.8 || /\.(webp|gif)$/i.test(img.src);

// A horizontal strip of images at one height, each at its own aspect ratio.
// Scrolls natively (trackpad, touch, shift+wheel); the buttons step one image.
export default function Gallery({ images, title }: { images: GalleryImage[]; title: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const onScroll = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const left = el.scrollLeft + 1;
    let i = 0;
    items.forEach((item, n) => {
      if (item.offsetLeft - items[0].offsetLeft <= left) i = n;
    });
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) i = items.length - 1;
    setIndex(i);
  }, []);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [onScroll]);

  const go = (step: number) => {
    const el = strip.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const target = items[Math.min(items.length - 1, Math.max(0, index + step))];
    el.scrollTo({ left: target.offsetLeft - items[0].offsetLeft, behavior: "smooth" });
  };

  if (images.length === 0) return null;
  const many = images.length > 1;

  return (
    <section className="gallery" aria-label="Images">
      <div className={`gallery-strip${many ? "" : " gallery-single"}`} ref={strip}>
        {images.map((img, i) => (
          <figure
            key={img.src}
            className={`gallery-item${shrinks(img) ? " gallery-wide" : ""}`}
            style={{ aspectRatio: `${img.width} / ${img.height}` }}
          >
            <Image
              src={img.src}
              alt={`${title}, image ${i + 1} of ${images.length}`}
              width={img.width}
              height={img.height}
              sizes={`${Math.ceil((img.width / img.height) * 75)}vh`}
              priority={i === 0}
            />
          </figure>
        ))}
      </div>
      {many && (
        <div className="gallery-controls">
          <span className="muted">
            {index + 1} / {images.length}
          </span>
          <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous image">
            ←
          </button>
          <button type="button" onClick={() => go(1)} disabled={index === images.length - 1} aria-label="Next image">
            →
          </button>
        </div>
      )}
    </section>
  );
}
