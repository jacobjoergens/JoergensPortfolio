// Data for the 3D Puzzle viewer, written by scripts/3d-puzzle/export.py.
export const ANIMALS = ["bunny", "dachshund", "giraffe", "fox"] as const;
export type AnimalId = (typeof ANIMALS)[number];

const ROOT = "/models/3d-puzzle";

interface AnimalInfo {
  // [label, x, y, z, vertex count, triangle count]; x, y, z is the grid cell
  pieces: [number, number, number, number, number, number][];
  verts: number;
  tris: number;
  ghostVerts: number;
  ghostTris: number;
  min: [number, number, number];
  max: [number, number, number];
}

export interface Manifest {
  quant: number;
  labels: string[];
  rotations: number[][];
  animals: Record<AnimalId, AnimalInfo>;
  // steps in building order: [piece, x, y, z, rotation]
  assemblies: Record<string, { match: number; steps: [number, number, number, number, number][] }>;
}

export interface Animal {
  info: AnimalInfo;
  pieces: { positions: Float32Array; index: Uint16Array }[];
  ghost: { positions: Float32Array; index: Uint16Array };
}

async function get(file: string) {
  const res = await fetch(`${ROOT}/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return res;
}

// Failed downloads are forgotten, so choosing the animal again retries them.
function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  let hit = cache.get(key);
  if (!hit) {
    hit = load();
    cache.set(key, hit);
    hit.catch(() => cache.delete(key));
  }
  return hit;
}

const manifests = new Map<string, Promise<Manifest>>();
const animals = new Map<string, Promise<Animal>>();

export function loadManifest() {
  return once(manifests, "manifest", async () => (await get("puzzle.json")).json() as Promise<Manifest>);
}

export function loadAnimal(id: AnimalId) {
  return once(animals, id, async () => {
    const [manifest, buffer] = await Promise.all([loadManifest(), get(`${id}.bin`).then((r) => r.arrayBuffer())]);
    const info = manifest.animals[id];
    let at = 0;
    const read = <T>(Type: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number) => {
      const view = new Type(buffer, at, n);
      at += n * Type.BYTES_PER_ELEMENT;
      return view;
    };
    const verts = read(Int16Array, info.verts * 3);
    const index = read(Uint16Array, info.tris * 3);
    const ghostVerts = read(Int16Array, info.ghostVerts * 3);
    const ghostIndex = read(Uint16Array, info.ghostTris * 3);

    let v = 0;
    let t = 0;
    const pieces = info.pieces.map(([, , , , nv, nt]) => {
      const piece = {
        positions: Float32Array.from(verts.subarray(v * 3, (v + nv) * 3), (n) => n / manifest.quant),
        index: index.slice(t * 3, (t + nt) * 3),
      };
      v += nv;
      t += nt;
      return piece;
    });
    return { info, pieces, ghost: { positions: Float32Array.from(ghostVerts, (n) => n / 1000), index: ghostIndex.slice() } };
  });
}
