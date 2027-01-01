"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ANIMALS, loadAnimal, loadManifest, type AnimalId } from "./puzzleData";
import { createPuzzleScene, LABEL_COLORS, type PuzzleScene } from "./puzzleScene";
import styles from "styles/components/puzzle.module.css";

const NAMES: Record<AnimalId, string> = { bunny: "Bunny", dachshund: "Wiener dog", giraffe: "Giraffe", fox: "Fox" };
const LABELS = ["Ears", "Head", "Body", "Feet"];
const DURATION = 11000;

interface Result {
  from: AnimalId;
  to: AnimalId;
  used: number;
  total: number;
  match: number;
}

export default function PuzzleViewer() {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PuzzleScene | null>(null);
  const position = useRef(0);
  const visible = useRef(false);
  const playingRef = useRef(false);
  const [from, setFrom] = useState<AnimalId>("bunny");
  const [to, setTo] = useState<AnimalId>("dachshund");
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const play = useCallback((on: boolean) => {
    playingRef.current = on;
    setPlaying(on);
  }, []);

  const seek = useCallback((p: number) => {
    position.current = p;
    setProgress(p);
    scene.current?.setProgress(p);
  }, []);

  useEffect(() => {
    const box = container.current!;
    try {
      scene.current = createPuzzleScene(box, canvas.current!);
    } catch {
      setError("This browser can't show the 3D view.");
      return;
    }
    const seen = new IntersectionObserver(([entry]) => (visible.current = entry.isIntersecting), { threshold: 0.25 });
    seen.observe(box);
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      const step = Math.min(100, now - last);
      last = now;
      if (visible.current && playingRef.current) {
        const p = Math.min(1, position.current + step / DURATION);
        seek(p);
        if (p === 1) play(false);
      }
      scene.current?.render();
      id = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(id);
      seen.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [play, seek]);

  useEffect(() => {
    let current = true;
    setResult(null);
    setError(null);
    play(false);
    Promise.all([loadManifest(), loadAnimal(from), loadAnimal(to)])
      .then(([manifest, source, target]) => {
        if (!current || !scene.current) return;
        const key = `${from}-${to}`;
        const { steps, match } = manifest.assemblies[key];
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        position.current = still ? 1 : 0;
        scene.current.setPair(manifest, source, target, key);
        seek(position.current);
        setResult({ from, to, used: steps.length, total: source.pieces.length, match });
        play(!still);
      })
      .catch(() => {
        if (!current) return;
        scene.current?.clear();
        setError("The models didn't load. Choose an animal to try again.");
      });
    return () => {
      current = false;
    };
  }, [from, to, play, seek]);

  // Picking the animal that is already on the other side swaps the two.
  const chooseFrom = (id: AnimalId) => {
    if (id === to) setTo(from);
    setFrom(id);
  };
  const chooseTo = (id: AnimalId) => {
    if (id === from) setFrom(to);
    setTo(id);
  };

  const toggle = () => {
    if (!playing && position.current >= 1) seek(0);
    play(!playing);
  };

  const row = (label: string, value: AnimalId, choose: (id: AnimalId) => void) => (
    <div className={styles.row} role="group" aria-label={label}>
      <span className={styles.label}>{label}</span>
      {ANIMALS.map((id) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => choose(id)}>
          {NAMES[id]}
        </button>
      ))}
    </div>
  );

  return (
    <section className={styles.puzzle} aria-label="Interactive 3D puzzle">
      <div className={styles.choices}>
        {row("Take apart", from, chooseFrom)}
        {row("Build", to, chooseTo)}
      </div>
      <div className={styles.view} ref={container}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Blocks cut from the ${NAMES[from].toLowerCase()} being assembled into the ${NAMES[to].toLowerCase()}`}
        />
        {(error || !result) && <p className={styles.status}>{error ?? "Loading"}</p>}
      </div>
      <div className={styles.controls}>
        <button type="button" onClick={toggle} disabled={!result} className={styles.play}>
          {playing ? "Pause" : progress >= 1 ? "Replay" : "Play"}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={progress}
          disabled={!result}
          aria-label="Assembly progress"
          aria-valuetext={`${Math.round(progress * 100)}% assembled`}
          onChange={(e) => {
            play(false);
            seek(Number(e.target.value));
          }}
        />
      </div>
      <div className={styles.notes}>
        <ul>
          {LABELS.map((label, i) => (
            <li key={label}>
              <span style={{ background: LABEL_COLORS[i] }} />
              {label}
            </li>
          ))}
        </ul>
        <p aria-live="polite">
          {result &&
            `${result.used} of ${result.total} ${NAMES[result.from].toLowerCase()} blocks used, ${Math.round(result.match * 100)}% match with the ${NAMES[result.to].toLowerCase()}`}
        </p>
      </div>
    </section>
  );
}
