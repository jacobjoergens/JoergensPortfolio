import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { createOrbit, attachViewerChrome, markHomeView } from "@/components/three/viewer";
import { centerAt, cornerPoints, createRotor, edgePoint, outline, place, polygon, type Vec2 } from "@/lib/geometry/rotor";

const LAYERS = 10; // times the polygon is drawn
const DEPTH = 1.3; // polygon circumradius is 1
const DURATION = 14000; // ms for the whole drawing
const DOT = { white: 0.018, color: 0.01 };

// Lights along each edge of the rotor, between its white corner lights.
// Positions and colors follow the 12-light version of the sculpture.
const EDGE_LIGHTS: [number, string][] = [
  [0.29, "#ff5500"],
  [0.395, "#ffa500"],
  [0.5, "#ffff00"],
  [0.605, "#ffa500"],
  [0.71, "#ff5500"],
];

interface Light {
  point: Vec2;
  color: string;
  white: boolean;
}

export interface SculptureScene {
  draw(sides: number): void;
  dispose(): void;
}

export function createScene(container: HTMLElement, canvas: HTMLCanvasElement): SculptureScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  const controls = createOrbit(camera, canvas, { pan: false });
  controls.minDistance = 1.5;
  controls.maxDistance = 12;
  attachViewerChrome(container, controls, camera);

  const dotGeometry = new THREE.SphereGeometry(1, 16, 12);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let group = new THREE.Group();
  let trails: { geometry: LineSegmentsGeometry; perStep: number }[] = [];
  let tool = new THREE.Group();
  let rotor = createRotor(3, Math.cos(Math.PI / 3));
  let steps = 0;
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let visible = true;

  const turnAt = (t: number) => (t * LAYERS * Math.PI * 2) / rotor.corners;
  const depthAt = (t: number) => (t - 0.5) * DEPTH;

  function lineMaterial(color: string, width: number) {
    const material = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width });
    material.resolution.set(container.clientWidth, container.clientHeight);
    return material;
  }

  function clear() {
    scene.remove(group);
    group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry && mesh.geometry !== dotGeometry) mesh.geometry.dispose();
      if (mesh.material) (mesh.material as THREE.Material).dispose();
    });
  }

  function build(sides: number) {
    clear();
    group = new THREE.Group();
    tool = new THREE.Group();
    trails = [];
    rotor = createRotor(sides, Math.cos(Math.PI / sides));

    const lights: Light[] = cornerPoints(rotor).map((point) => ({ point, color: "#ffffff", white: true }));
    for (let k = 0; k < rotor.corners; k++) {
      for (const [fraction, color] of EDGE_LIGHTS) {
        lights.push({ point: edgePoint(rotor, k, fraction), color, white: false });
      }
    }

    // A multiple of `sides`, so samples land where a corner meets a new side.
    const perLayer = sides * Math.round(160 / sides);
    steps = perLayer * LAYERS;
    const centers = Array.from({ length: steps + 1 }, (_, i) => centerAt(rotor, turnAt(i / steps)));

    // One set of segments per color, ordered in time, so drawing the first
    // few steps of a set shows the sculpture part way through.
    for (const color of Array.from(new Set(lights.map((l) => l.color)))) {
      const set = lights.filter((l) => l.color === color);
      const positions = new Float32Array(steps * set.length * 6);
      let o = 0;
      for (let i = 0; i < steps; i++) {
        for (const light of set) {
          for (const at of [i, i + 1]) {
            const [x, y] = place(light.point, turnAt(at / steps), centers[at]);
            positions[o++] = x;
            positions[o++] = y;
            positions[o++] = depthAt(at / steps);
          }
        }
      }
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(positions);
      group.add(new LineSegments2(geometry, lineMaterial(color, set[0].white ? 1.8 : 1)));
      trails.push({ geometry, perStep: set.length });
    }

    const shape = outline(rotor);
    const loop = shape.flatMap((p, i) => {
      const q = shape[(i + 1) % shape.length];
      return [p[0], p[1], 0, q[0], q[1], 0];
    });
    const outlineGeometry = new LineSegmentsGeometry();
    outlineGeometry.setPositions(loop);
    tool.add(new LineSegments2(outlineGeometry, lineMaterial("#808080", 2)));
    for (const light of lights) {
      const dot = new THREE.Mesh(dotGeometry, new THREE.MeshBasicMaterial({ color: light.color }));
      dot.scale.setScalar(light.white ? DOT.white : DOT.color);
      dot.position.set(light.point[0], light.point[1], 0);
      tool.add(dot);
    }
    group.add(tool);

    // Center the polygon in the view: odd ones reach higher than they sit deep.
    const ys = polygon(sides, rotor.inradius).map(([, y]) => y);
    group.position.y = -(Math.max(...ys) + Math.min(...ys)) / 2;
    scene.add(group);
  }

  function show(t: number) {
    const done = Math.floor(t * steps);
    for (const { geometry, perStep } of trails) geometry.instanceCount = done * perStep;
    const [x, y] = centerAt(rotor, turnAt(t));
    tool.position.set(x, y, depthAt(t));
    tool.rotation.z = turnAt(t);
  }

  // Start slowly, so the first pass around the polygon is easy to follow.
  const progress = () => Math.pow(Math.min(1, elapsed / DURATION), 1.6);

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const delta = Math.max(0, Math.min(100, now - last));
    last = now;
    if (elapsed < DURATION) {
      elapsed += delta;
      show(progress());
    }
    controls.update();
    renderer.render(scene, camera);
  }

  function run() {
    cancelAnimationFrame(frame);
    if (!visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  let framed = 0;
  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    group.traverse((object) => {
      const material = (object as THREE.Mesh).material;
      if (material instanceof LineMaterial) material.resolution.set(width, height);
    });
    // Fit the sculpture again when the proportions change.
    if (Math.abs(camera.aspect - framed) > 0.01) {
      framed = camera.aspect;
      const distance = 3.9 / Math.min(1, camera.aspect);
      camera.position.set(0.1, 0.05, 1).normalize().multiplyScalar(distance);
      controls.target.set(0, 0, 0);
      markHomeView(controls);
    }
  }

  const resizing = new ResizeObserver(resize);
  resizing.observe(container);
  const watching = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  watching.observe(container);

  return {
    draw(sides) {
      build(sides);
      elapsed = still ? DURATION : 0;
      show(progress());
      run();
    },
    dispose() {
      cancelAnimationFrame(frame);
      resizing.disconnect();
      watching.disconnect();
      clear();
      dotGeometry.dispose();
      controls.dispose();
      renderer.dispose();
      container.querySelector(".viewer-chrome")?.remove();
    },
  };
}
