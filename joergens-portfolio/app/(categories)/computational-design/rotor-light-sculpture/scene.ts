import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { createOrbit, attachViewerChrome, markHomeView } from "@/components/three/viewer";
import { createRobot } from "./robot";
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

// Ramp for denser versions: yellow in the middle of an edge, through the
// orange and red above, to a deep red at the corners.
const RAMP: [number, THREE.Color][] = [
  [0, new THREE.Color("#ffff00")],
  [0.105, new THREE.Color("#ffa500")],
  [0.21, new THREE.Color("#ff5500")],
  [0.5, new THREE.Color("#e00020")],
];

function rampColor(fraction: number) {
  const d = Math.abs(fraction - 0.5);
  const i = Math.max(1, RAMP.findIndex(([stop]) => d <= stop));
  const [from, a] = RAMP[i - 1];
  const [to, b] = RAMP[i];
  return a.clone().lerp(b, (d - from) / (to - from));
}

function edgeLights(perEdge: number): [number, string][] {
  if (perEdge === EDGE_LIGHTS.length) return EDGE_LIGHTS;
  return Array.from({ length: perEdge }, (_, i) => {
    const fraction = (i + 1) / (perEdge + 1);
    return [fraction, `#${rampColor(fraction).getHexString()}`];
  });
}

// Where the camera looks from, and at what, with and without the robot.
const VIEWS: Record<string, { from: [number, number, number]; at: [number, number, number]; distance: number }> = {
  sculpture: { from: [0.1, 0.05, 1], at: [0, 0, 0], distance: 3.9 },
  robot: { from: [1, 0.22, 0.62], at: [0, -0.2, -1.15], distance: 7.6 },
};

interface Light {
  point: Vec2;
  color: string;
  white: boolean;
}

export interface SculptureScene {
  // Keeps the current progress unless `restart` is set.
  draw(sides: number, perEdge: number, restart: boolean): void;
  showRobot(on: boolean): void;
  dispose(): void;
}

export function createScene(container: HTMLElement, canvas: HTMLCanvasElement, withRobot: boolean): SculptureScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  const controls = createOrbit(camera, canvas, { pan: false });
  controls.minDistance = 1.5;
  controls.maxDistance = 16;
  attachViewerChrome(container, controls, camera);

  const dotGeometry = new THREE.SphereGeometry(1, 16, 12);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const robot = createRobot();
  robot.object.visible = withRobot;
  if (withRobot) robot.load();
  scene.add(robot.object);

  let path: LineSegments2 | null = null;
  let group = new THREE.Group();
  let trails: ((step: number) => void)[] = [];
  let tool = new THREE.Group();
  let rotor = createRotor(3, Math.cos(Math.PI / 3));
  let steps = 0;
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let visible = true;

  const turnAt = (t: number) => (t * LAYERS * Math.PI * 2) / rotor.corners;
  // Front to back: the robot pulls the tool towards itself.
  const depthAt = (t: number) => (0.5 - t) * DEPTH;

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

  // Lights of one color, as lines with a width in pixels.
  function wideTrail(set: Light[], centers: Vec2[]) {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(trailPositions(set, centers));
    group.add(new LineSegments2(geometry, lineMaterial(set[0].color, set[0].white ? 1.8 : 1)));
    trails.push((step) => (geometry.instanceCount = step * set.length));
  }

  // Many lights, as hairlines that add up where they cross.
  function fineTrail(set: Light[], centers: Vec2[]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(trailPositions(set, centers), 3));
    const colors = new Float32Array(steps * set.length * 6);
    const row = new Float32Array(set.flatMap(({ color }) => {
      const { r, g, b } = new THREE.Color(color);
      return [r, g, b, r, g, b];
    }));
    for (let i = 0; i < steps; i++) colors.set(row, i * row.length);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 3.4 / Math.pow(set.length / rotor.corners, 0.9),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    group.add(lines);
    trails.push((step) => geometry.setDrawRange(0, step * set.length * 2));
  }

  // Segments ordered in time, so drawing the first few steps shows the
  // sculpture part way through.
  function trailPositions(set: Light[], centers: Vec2[]) {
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
    return positions;
  }

  function build(sides: number, perEdge: number) {
    clear();
    group = new THREE.Group();
    tool = new THREE.Group();
    trails = [];
    rotor = createRotor(sides, Math.cos(Math.PI / sides));

    const lights: Light[] = cornerPoints(rotor).map((point) => ({ point, color: "#ffffff", white: true }));
    for (let k = 0; k < rotor.corners; k++) {
      for (const [fraction, color] of edgeLights(perEdge)) {
        lights.push({ point: edgePoint(rotor, k, fraction), color, white: false });
      }
    }

    // A multiple of `sides`, so samples land where a corner meets a new side.
    const dense = perEdge > EDGE_LIGHTS.length;
    const perLayer = sides * Math.round((dense ? 100 : 160) / sides);
    steps = perLayer * LAYERS;
    const centers = Array.from({ length: steps + 1 }, (_, i) => centerAt(rotor, turnAt(i / steps)));

    wideTrail(lights.filter((l) => l.white), centers);
    const colored = lights.filter((l) => !l.white);
    if (dense) fineTrail(colored, centers);
    else {
      for (const color of Array.from(new Set(colored.map((l) => l.color)))) {
        wideTrail(colored.filter((l) => l.color === color), centers);
      }
    }

    // The path of the tool center point, drawn over the lights.
    const pathGeometry = new LineSegmentsGeometry();
    pathGeometry.setPositions(
      centers.slice(1).flatMap(([x, y], i) => [
        centers[i][0], centers[i][1], depthAt(i / steps),
        x, y, depthAt((i + 1) / steps),
      ])
    );
    const pathMaterial = lineMaterial("#ffffff", 2.5);
    pathMaterial.depthTest = false;
    pathMaterial.transparent = true;
    path = new LineSegments2(pathGeometry, pathMaterial);
    path.renderOrder = 20;
    path.visible = robot.object.visible;
    group.add(path);
    trails.push((step) => (pathGeometry.instanceCount = step));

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
      dot.scale.setScalar(light.white ? DOT.white : dense ? DOT.color * 0.6 : DOT.color);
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
    for (const reveal of trails) reveal(done);
    const [x, y] = centerAt(rotor, turnAt(t));
    tool.position.set(x, y, depthAt(t));
    tool.rotation.z = turnAt(t);
    robot.reach(tool.position.clone().add(group.position), turnAt(t));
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
    if (move) move(now);
    controls.update();
    renderer.render(scene, camera);
  }

  function run() {
    cancelAnimationFrame(frame);
    if (!visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // Goes to the view for the current mode, which "Reset view" then returns to.
  let move: ((now: number) => void) | null = null;
  function frameView(animate: boolean) {
    const view = robot.object.visible ? VIEWS.robot : VIEWS.sculpture;
    const toTarget = new THREE.Vector3(...view.at);
    const toPosition = new THREE.Vector3(...view.from)
      .normalize()
      .multiplyScalar(view.distance / Math.min(1, camera.aspect))
      .add(toTarget);
    const arrive = () => {
      move = null;
      camera.position.copy(toPosition);
      controls.target.copy(toTarget);
      markHomeView(controls);
    };
    if (!animate || still) return arrive();
    const fromTarget = controls.target.clone();
    const fromPosition = camera.position.clone();
    const start = performance.now();
    move = (now) => {
      const t = Math.min(1, Math.max(0, now - start) / 900);
      const k = t * t * (3 - 2 * t);
      camera.position.lerpVectors(fromPosition, toPosition, k);
      controls.target.lerpVectors(fromTarget, toTarget, k);
      if (t === 1) arrive();
    };
  }
  controls.addEventListener("start", () => (move = null));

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
      frameView(false);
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
    draw(sides, perEdge, restart) {
      build(sides, perEdge);
      if (restart) elapsed = still ? DURATION : 0;
      show(progress());
      run();
    },
    showRobot(on) {
      if (on) robot.load();
      robot.object.visible = on;
      if (path) path.visible = on;
      frameView(true);
    },
    dispose() {
      cancelAnimationFrame(frame);
      resizing.disconnect();
      watching.disconnect();
      clear();
      robot.dispose();
      dotGeometry.dispose();
      controls.dispose();
      renderer.dispose();
      container.querySelector(".viewer-chrome")?.remove();
    },
  };
}
