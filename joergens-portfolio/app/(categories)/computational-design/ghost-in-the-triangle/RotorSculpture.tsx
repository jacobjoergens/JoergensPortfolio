"use client";
import { useEffect, useRef, useState } from "react";
import type { SculptureScene } from "./scene";
import styles from "styles/pages/rotor.module.css";

const SHAPES: [number, string][] = [
  [3, "Triangle"],
  [4, "Square"],
  [5, "Pentagon"],
  [6, "Hexagon"],
  [7, "Heptagon"],
  [8, "Octagon"],
];

// The sculpture drawn by the rotor of a chosen polygon.
export default function RotorSculpture() {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<SculptureScene | null>(null);
  const [sides, setSides] = useState(3);
  const chosen = useRef(sides);

  useEffect(() => {
    let cancelled = false;
    import("./scene").then(({ createScene }) => {
      if (cancelled || !container.current || !canvas.current) return;
      scene.current = createScene(container.current, canvas.current);
      scene.current.draw(chosen.current);
    });
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const draw = (n: number) => {
    chosen.current = n;
    setSides(n);
    scene.current?.draw(n);
  };

  const name = SHAPES.find(([n]) => n === sides)![1].toLowerCase();

  return (
    <section className={styles.sculpture} aria-label="Interactive light sculpture">
      <div className={styles.view} ref={container}>
        <canvas ref={canvas} role="img" aria-label={`Light sculpture drawn by the rotor of a ${name}`} />
      </div>
      <div className={styles.controls}>
        <div className={styles.shapes} role="group" aria-label="Shape">
          {SHAPES.map(([n, label]) => (
            <button key={n} type="button" aria-pressed={n === sides} onClick={() => draw(n)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => draw(sides)}>
          Draw again
        </button>
      </div>
    </section>
  );
}
