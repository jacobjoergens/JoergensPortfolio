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

// Colored lights along each edge of the rotor. 5 is the 12-light
// version from the project, for the triangle.
const DENSITIES = [5, 10, 20, 40];

// The sculpture drawn by the rotor of a chosen polygon.
export default function RotorSculpture() {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<SculptureScene | null>(null);
  const [sides, setSides] = useState(3);
  const [perEdge, setPerEdge] = useState(40);
  const [robot, setRobot] = useState(true);
  const chosen = useRef({ sides, perEdge, robot });

  useEffect(() => {
    let cancelled = false;
    import("./scene").then(({ createScene }) => {
      if (cancelled || !container.current || !canvas.current) return;
      scene.current = createScene(container.current, canvas.current, chosen.current.robot);
      scene.current.draw(chosen.current.sides, chosen.current.perEdge, true);
    });
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const draw = (n: number, density: number, restart: boolean) => {
    chosen.current = { ...chosen.current, sides: n, perEdge: density };
    setSides(n);
    setPerEdge(density);
    scene.current?.draw(n, density, restart);
  };

  const toggleRobot = () => {
    chosen.current.robot = !robot;
    scene.current?.showRobot(!robot);
    setRobot(!robot);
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
            <button key={n} type="button" aria-pressed={n === sides} onClick={() => draw(n, perEdge, true)}>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.shapes} role="group" aria-label="Lights per edge">
          <span>Lights per edge</span>
          {DENSITIES.map((n) => (
            <button key={n} type="button" aria-pressed={n === perEdge} onClick={() => draw(sides, n, false)}>
              {n}
            </button>
          ))}
        </div>
        <div className={styles.shapes}>
          <button type="button" aria-pressed={robot} onClick={toggleRobot}>
            Robot and TCP path
          </button>
        </div>
        <button type="button" onClick={() => draw(sides, perEdge, true)}>
          Draw again
        </button>
      </div>
    </section>
  );
}
