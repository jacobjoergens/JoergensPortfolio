import * as THREE from "three";
import { attachViewerChrome, createOrbit, markHomeView, Z_UP } from "@/components/three/viewer";
import type { Animal, Manifest } from "./puzzleData";

export const LABEL_COLORS = ["#d8372c", "#3c8a4a", "#3457c9", "#f0c62d"];

const FLIGHT = 0.12; // share of the whole animation that one block spends in the air
const GAP = 4; // grid cells between the two animals

interface Flight {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  turn: THREE.Quaternion;
  start: number;
}

const ease = (t: number) => t * t * (3 - 2 * t);

export function createPuzzleScene(container: HTMLElement, canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 1000);
  camera.up.set(0, 0, 1);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb0b0aa, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-3, -5, 8);
  scene.add(sun);

  const controls = createOrbit(camera, canvas, { up: Z_UP, pan: false });
  // Leave the wheel and vertical swipes to the page.
  controls.enableZoom = false;
  canvas.style.touchAction = "pan-y";
  attachViewerChrome(container, controls, camera, { hint: "Drag to orbit" });

  const blocks = LABEL_COLORS.map((color) => new THREE.MeshLambertMaterial({ color }));
  // Blocks that end up unused turn grey, so they don't read as loose pieces.
  const spare = LABEL_COLORS.map((color) => new THREE.MeshLambertMaterial({ color }));
  const spareColor = new THREE.Color("#c9c9c4");
  const ghostMaterial = new THREE.MeshLambertMaterial({ color: "#8a8a86", transparent: true, opacity: 0.16, depthWrite: false });

  let world: THREE.Group | null = null;
  let flights: Flight[] = [];
  let outline: { source: THREE.Vector3[]; target: THREE.Vector3[] } = { source: [], target: [] };
  let sizes: { source: THREE.Box3; target: THREE.Box3 } | null = null;
  let sourceGroup: THREE.Group | null = null;
  let progress = 0;
  let stacked: boolean | null = null;
  let dirty = true;

  const flat = (part: { positions: Float32Array; index: Uint16Array }) => {
    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute("position", new THREE.BufferAttribute(part.positions, 3));
    indexed.setIndex(new THREE.BufferAttribute(part.index, 1));
    const geometry = indexed.toNonIndexed();
    geometry.computeVertexNormals();
    return geometry;
  };

  function clear() {
    world?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    if (world) scene.remove(world);
    world = null;
    flights = [];
  }

  function place(p: number) {
    progress = p;
    const offset = sourceGroup!.position;
    const lift = stacked ? 0 : 4;
    for (const f of flights) {
      const t = Math.min(1, Math.max(0, (p - f.start + 1e-9) / FLIGHT));
      const k = ease(t);
      f.mesh.position.lerpVectors(f.from, f.to, k).addScaledVector(offset, 1 - k);
      f.mesh.position.z += Math.sin(Math.PI * k) * lift;
      f.mesh.quaternion.identity().slerp(f.turn, k);
    }
    spare.forEach((m, i) => m.color.copy(blocks[i].color).lerp(spareColor, ease(Math.max(0, p - 0.7) / 0.3)));
    dirty = true;
  }

  // Source beside the target on wide screens, above it on narrow ones.
  function frame() {
    if (!sizes || !sourceGroup) return;
    const { source, target } = sizes;
    stacked = camera.aspect < 1.25;
    if (stacked) {
      sourceGroup.position.set(
        (target.min.x + target.max.x - source.min.x - source.max.x) / 2,
        (target.min.y + target.max.y - source.min.y - source.max.y) / 2,
        target.max.z - source.min.z + GAP,
      );
    } else {
      sourceGroup.position.set(target.min.x - GAP - source.max.x, (target.min.y + target.max.y - source.min.y - source.max.y) / 2, target.min.z - source.min.z);
    }
    // Centre the outlines on screen, then move back until they fit.
    const offset = sourceGroup.position;
    const points = [...outline.target, ...outline.source.map((v) => v.clone().add(offset))];
    const direction = new THREE.Vector3(-0.3, -1, 0.28).normalize();
    const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    camera.position.copy(center).add(direction);
    camera.lookAt(center);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.88;
    const tanH = tanV * camera.aspect;
    const d = new THREE.Vector3();
    let distance = 0;
    for (let pass = 0; pass < 4; pass++) {
      distance = 0;
      for (const p of points) {
        d.subVectors(p, center);
        const near = d.dot(direction);
        distance = Math.max(distance, near + Math.abs(d.dot(right)) / tanH, near + Math.abs(d.dot(up)) / tanV);
      }
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of points) {
        d.subVectors(p, center);
        const depth = distance - d.dot(direction);
        const x = d.dot(right) / depth;
        const y = d.dot(up) / depth;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      center.addScaledVector(right, ((x0 + x1) / 2) * distance).addScaledVector(up, ((y0 + y1) / 2) * distance);
    }
    camera.position.copy(center).addScaledVector(direction, distance);
    controls.target.copy(center);
    markHomeView(controls);
    place(progress);
  }

  function setPair(manifest: Manifest, source: Animal, target: Animal, key: string) {
    clear();
    world = new THREE.Group();
    sourceGroup = new THREE.Group();
    const box = (a: Animal) => new THREE.Box3(new THREE.Vector3(...a.info.min), new THREE.Vector3(...a.info.max));
    sizes = { source: box(source), target: box(target) };

    const points = (a: Animal) => {
      const list: THREE.Vector3[] = [];
      for (let i = 0; i < a.ghost.positions.length; i += 3) list.push(new THREE.Vector3().fromArray(a.ghost.positions, i));
      return list;
    };
    outline = { source: points(source), target: points(target) };

    sourceGroup.add(new THREE.Mesh(flat(source.ghost), ghostMaterial));
    world.add(sourceGroup, new THREE.Mesh(flat(target.ghost), ghostMaterial));

    const steps = manifest.assemblies[key].steps;
    const order = new Map(steps.map((s, i) => [s[0], i]));
    source.info.pieces.forEach(([label, x, y, z], i) => {
      const n = order.get(i);
      const mesh = new THREE.Mesh(flat(source.pieces[i]), (n === undefined ? spare : blocks)[label]);
      if (n === undefined) {
        // not needed: stays where it was
        mesh.position.set(x, y, z);
        sourceGroup!.add(mesh);
        return;
      }
      const [, tx, ty, tz, r] = steps[n];
      const m = manifest.rotations[r];
      const turn = new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
      world!.add(mesh);
      flights.push({
        mesh,
        from: new THREE.Vector3(x, y, z),
        to: new THREE.Vector3(tx, ty, tz),
        turn: new THREE.Quaternion().setFromRotationMatrix(turn),
        start: (n / Math.max(1, steps.length - 1)) * (1 - FLIGHT),
      });
    });
    scene.add(world);
    frame();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
    dirty = true;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  controls.addEventListener("change", () => (dirty = true));
  resize();

  return {
    setPair,
    setProgress: place,
    clear() {
      clear();
      dirty = true;
    },
    render() {
      controls.update();
      if (!dirty) return;
      dirty = false;
      renderer.render(scene, camera);
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      clear();
      [...blocks, ...spare, ghostMaterial].forEach((m) => m.dispose());
      renderer.dispose();
      container.querySelector(".viewer-chrome")?.remove();
    },
  };
}

export type PuzzleScene = ReturnType<typeof createPuzzleScene>;
