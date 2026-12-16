// Minimum rectangular partitioning, run in the browser.
//
// A line-for-line port of the Python that ran on AWS Lambda (ingest.py, degenerateDecomposition.py,
// nondegenerateDecomposition.py, min-rect-partition.py). Same two calls, same JSON shapes:
//   stagePartitioning({ crvPoints, k }) -> { bipartite_figures, setLength }
//   getPartition({ degSetIndex, index }) -> { regions, k, numNonDegParts, colors }
// Like the Lambda, it keeps the staged polygon between calls.
//
// Python compared edges (tuples of vertex tuples) by value and corners by identity. Here an edge carries a
// string key so value comparisons are key comparisons; corners are plain objects compared by reference.

export type Vertex = number[];

export interface Edge {
  0: Vertex;
  1: Vertex;
  key: string;
}

const vkey = (v: Vertex) => v.map((x) => (Object.is(x, -0) ? 0 : x)).join(',');
const edge = (a: Vertex, b: Vertex): Edge => ({ 0: a, 1: b, key: `${vkey(a)}>${vkey(b)}` });
const sameEdge = (a: Edge, b: Edge) => a.key === b.key;
const sub = (a: Vertex, b: Vertex) => a.map((x, i) => x - b[i]);
const sum = (a: Vertex) => a.reduce((s, x) => s + x, 0);
const norm = (a: Vertex) => Math.sqrt(a.reduce((s, x) => s + x * x, 0));
const dot = (a: Vertex, b: Vertex) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
/** Python's % (result has the sign of the divisor). */
const pmod = (a: number, n: number) => ((a % n) + n) % n;
/** Python's round(x, 6) as a dictionary key. */
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const removeItem = <T>(arr: T[], item: T) => {
  const i = arr.indexOf(item);
  if (i < 0) throw new Error('list.remove(x): x not in list');
  arr.splice(i, 1);
};

type Oper = (a: number, b: number) => boolean;
const gt: Oper = (a, b) => a > b;
const lt: Oper = (a, b) => a < b;

type HorVer = 'horizontal' | 'vertical';
const HORVER: HorVer[] = ['horizontal', 'vertical'];

// ---------------------------------------------------------------------------------------------
// ingest.py

export class Corner {
  prev: Corner | null = null;
  next: Corner | null = null;
  vertex: Vertex;
  prev_edge: Edge;
  next_edge: Edge;
  horizontal!: Edge;
  vertical!: Edge;
  concave = false;
  list_index = 0;
  index = 0;

  constructor(leg_a: Edge, vertex: Vertex, leg_b: Edge) {
    this.vertex = vertex;
    this.prev_edge = leg_a;
    this.next_edge = leg_b;
    this.assignLegs(leg_a, leg_b);
  }

  assignLegs(leg_a: Edge, leg_b: Edge) {
    if (leg_a[0][0] === leg_a[1][0]) {
      this.vertical = leg_a;
      this.horizontal = leg_b;
    } else {
      this.vertical = leg_b;
      this.horizontal = leg_a;
    }
  }
}

export class CornerList {
  head: Corner | null = null;
  tail: Corner | null = null;
  length = 0;
  concave_count = 0;
  exterior = false;
  horizontal_edges = new Map<string, Edge>();
  vertical_edges = new Map<string, Edge>();

  make(c: Corner, list_index: number) {
    if (this.tail === null) {
      this.head = c;
      this.tail = c;
    } else {
      c.prev = this.tail;
      this.tail.next = c;
      this.tail = c;
      this.tail.next = this.head;
      this.head!.prev = this.tail;
    }
    c.index = this.length;
    this.length += 1;
    this.horizontal_edges.set(c.horizontal.key, c.horizontal);
    this.vertical_edges.set(c.vertical.key, c.vertical);
    c.list_index = list_index;
  }

  stitch(prev: Corner, c: Corner, next: Corner, isNew: boolean) {
    next.prev = c;
    next.prev_edge = c.next_edge;
    c.next = next;
    prev.next = c;
    prev.next_edge = c.prev_edge;
    c.prev = prev;
    next.assignLegs(next.prev_edge, next.next_edge);
    prev.assignLegs(prev.prev_edge, prev.next_edge);
    if (!isNew) c.assignLegs(c.prev_edge, c.next_edge);
  }

  updateState(list_index: number) {
    const start = this.head!;
    start.index = 0;
    start.list_index = list_index;
    let cur = start.next!;
    this.length = 1;
    this.concave_count = start.concave ? 1 : 0;
    this.horizontal_edges = new Map([[start.horizontal.key, start.horizontal]]);
    this.vertical_edges = new Map([[start.vertical.key, start.vertical]]);
    while (cur !== start) {
      this.concave_count += cur.concave ? 1 : 0;
      this.horizontal_edges.set(cur.horizontal.key, cur.horizontal);
      this.vertical_edges.set(cur.vertical.key, cur.vertical);
      cur.index = this.length;
      cur.list_index = list_index;
      this.length += 1;
      cur = cur.next!;
    }
  }

  iterLoop(): { edges: Edge[]; vertices: Vertex[] } {
    let cur = this.head!;
    const edges: Edge[] = [];
    const vertices: Vertex[] = [];
    for (let i = 0; i < this.length; i++) {
      edges.push(cur.next_edge);
      vertices.push(cur.vertex);
      cur = cur.next!;
    }
    return { edges, vertices };
  }

  copyList(conversion: Map<Corner, Corner>): CornerList {
    const out = new CornerList();
    let cur = this.head!;
    for (let i = 0; i < this.length; i++) {
      const c = new Corner(cur.prev_edge, cur.vertex, cur.next_edge);
      c.concave = cur.concave;
      out.make(c, cur.list_index);
      conversion.set(cur, c);
      cur = cur.next!;
    }
    out.concave_count = this.concave_count;
    return out;
  }
}

type Chord = [Corner, Corner];

function calculateExtents(vertices: Vertex[]): number {
  let best = 0;
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[best];
    if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) best = i;
  }
  return best;
}

function polygonArea(pts: Vertex[]): number {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(s) / 2;
}

function cross3(a: Vertex, b: Vertex): Vertex {
  const [ax, ay, az = 0] = a, [bx, by, bz = 0] = b;
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

export function digestCurves(curveData: Vertex[][]): CornerList[] {
  let inputVertices: Vertex[][] = [];
  let inputEdges: Edge[][] = [];
  const areas: number[] = [];
  for (let i = 0; i < curveData.length; i++) {
    inputVertices.push([]);
    inputEdges.push([]);
    for (let j = 0; j < curveData[i].length; j++) {
      inputVertices[i].push(curveData[i][j].slice());
      if (j > 0) inputEdges[i].push(edge(inputVertices[i][j - 1], inputVertices[i][j]));
    }
    // Rhino.Compute's AreaMassProperties on the closed polyline; the shoelace formula gives the same number.
    areas.push(polygonArea(curveData[i]));
  }

  if (curveData.length > 1) {
    let maxI = 0;
    for (let i = 1; i < areas.length; i++) if (areas[i] > areas[maxI]) maxI = i;
    if (maxI !== 0) {
      const move = <T>(arr: T[]) => arr.unshift(arr.splice(maxI, 1)[0]);
      move(inputVertices);
      move(inputEdges);
    }
  }

  const cornerLists: CornerList[] = [];
  for (let i = 0; i < inputVertices.length; i++) {
    const vertices = inputVertices[i];
    const edges = inputEdges[i];
    cornerLists.push(new CornerList());
    vertices.pop(); // closed input: the last vertex repeats the first
    const n = vertices.length;
    const leftmost = calculateExtents(vertices);
    if (i === 0) cornerLists[0].exterior = true;

    const trailing = edges[pmod(leftmost - 1, n)];
    const leading = edges[pmod(leftmost, n)];
    const c = cross3(sub(trailing[1], trailing[0]), sub(leading[1], leading[0]))[2];
    const rhrule = c / Math.abs(c);
    const flow = (cornerLists[i].exterior && rhrule === -1) || (!cornerLists[i].exterior && rhrule === 1) ? -1 : 1;

    for (let j = 0; j < n; j++) {
      const V = vertices[pmod(leftmost + j * flow, n)];
      let next_edge: Edge, prev_edge: Edge;
      if (flow === -1) {
        next_edge = edges[pmod(leftmost + (j + 1) * flow, n)];
        prev_edge = edges[pmod(leftmost + j * flow, n)];
      } else {
        next_edge = edges[pmod(leftmost + j * flow, n)];
        prev_edge = edges[pmod(leftmost + (j - 1) * flow, n)];
      }
      const z = cross3(sub(prev_edge[1], prev_edge[0]), sub(next_edge[1], next_edge[0]));
      const zz = z[2] / norm(z);
      const corner = new Corner(prev_edge, V, next_edge);
      if (zz === -1) {
        corner.concave = true;
        cornerLists[i].concave_count += 1;
      }
      cornerLists[i].make(corner, i);
    }
  }
  return cornerLists;
}

function concaveCorners(lists: CornerList[]): Corner[] {
  const out: Corner[] = [];
  for (const list of lists) {
    let cur = list.head!;
    if (cur.concave) out.push(cur);
    cur = cur.next!;
    while (cur !== list.head) {
      if (cur.concave) out.push(cur);
      cur = cur.next!;
    }
  }
  return out;
}
export const findConcaveVertices = concaveCorners;

export function sortTransverseSegments(
  corner: Corner, cornerLists: CornerList[], dir: number, oper: Oper, strict = false,
): { intersectionCorner: Corner | null; extLength: number | null; intersectionList: number | null } {
  const opdir = (dir + 1) % 2;
  const relevant = dir === 0 ? 'vertical_edges' : 'horizontal_edges';
  const v = corner.vertex;
  const overlap = strict
    ? (s: Edge) => oper(s[0][dir], v[dir]) && Math.min(s[0][opdir], s[1][opdir]) <= v[opdir] && v[opdir] <= Math.max(s[0][opdir], s[1][opdir])
    : (s: Edge) => oper(s[0][dir], v[dir]) && Math.min(s[0][opdir], s[1][opdir]) < v[opdir] && v[opdir] < Math.max(s[0][opdir], s[1][opdir]);
  const edges: Edge[] = [];
  for (const list of cornerLists) for (const s of list[relevant].values()) if (overlap(s)) edges.push(s);
  if (oper === gt) edges.sort((a, b) => a[0][dir] - b[0][dir]);
  else edges.sort((a, b) => -a[0][dir] - -b[0][dir]);

  let intersectionCorner: Corner | null = null, extLength: number | null = null, intersectionList: number | null = null;
  if (edges.length > 0) {
    for (let i = 0; i < cornerLists.length; i++) {
      if (cornerLists[i][relevant].has(edges[0].key)) {
        intersectionList = i;
        extLength = Math.abs(v[dir] - edges[0][0][dir]);
        break;
      }
    }
    const list = cornerLists[intersectionList!];
    let cur = list.head!;
    for (let j = 0; j < list.length; j++) {
      if (sameEdge(cur.next_edge, edges[0])) { intersectionCorner = cur; break; }
      cur = cur.next!;
    }
  }
  return { intersectionCorner, extLength, intersectionList };
}

export function findColinearVertices(cornerLists: CornerList[], concave: Corner[], dir: number): Chord[] {
  const opdir = (dir + 1) % 2;
  const chords: Chord[] = [];
  const byCoor = new Map<number, Corner[]>();
  for (const c of concave) {
    const k = round6(c.vertex[opdir]);
    if (!byCoor.has(k)) byCoor.set(k, []);
    byCoor.get(k)!.push(c);
  }
  while (concave.length > 0) {
    const colinear = byCoor.get(round6(concave[0].vertex[opdir]))!;
    const a = colinear[0];
    const extension = sameEdge(a[HORVER[dir]], a.next_edge) ? sub(a.vertex, a.next!.vertex) : sub(a.vertex, a.prev!.vertex);
    const extDot = sum(extension);
    const oper = extDot < 0 ? lt : gt;
    const sign = extDot / Math.abs(extDot);
    const bs = colinear.slice(1).filter((c) => oper(c.vertex[dir], a.vertex[dir]));
    if (bs.length > 0) {
      bs.sort((p, q) => sign * p.vertex[dir] - sign * q.vertex[dir]);
      const b = bs[0];
      const pair = sub(b.vertex, a.vertex);
      const { extLength } = sortTransverseSegments(a, cornerLists, dir, oper, true);
      if (extLength && extLength >= Math.abs(pair[dir])) {
        chords.push([a, b]);
        removeItem(colinear, a);
        removeItem(colinear, b);
        removeItem(concave, a);
        removeItem(concave, b);
      } else {
        removeItem(colinear, a);
        removeItem(concave, a);
      }
    } else {
      removeItem(colinear, a);
      removeItem(concave, a);
    }
  }
  return chords;
}

type Intersection = [Chord, Chord, { point: Vertex }];

export function findIntersections(horizontal: Chord[], vertical: Chord[]): Intersection[] {
  const out: Intersection[] = [];
  const hRemove = new Set<Chord>(), vRemove = new Set<Chord>();
  for (let i = horizontal.length - 1; i >= 0; i--) {
    const it = [horizontal[i][0].vertex, horizontal[i][1].vertex].sort((a, b) => a[0] - b[0]);
    for (let j = vertical.length - 1; j >= 0; j--) {
      const cp = [vertical[j][0].vertex, vertical[j][1].vertex].sort((a, b) => a[1] - b[1]);
      if (round6(it[0][0]) <= round6(cp[0][0]) && round6(cp[0][0]) <= round6(it[1][0])) {
        if (round6(cp[0][1]) <= round6(it[0][1]) && round6(it[0][1]) <= round6(cp[1][1])) {
          out.push([horizontal[i], vertical[j], { point: [cp[0][0], it[0][1], 0] }]);
          hRemove.add(horizontal[i]);
          vRemove.add(vertical[j]);
        }
      }
    }
  }
  for (const c of hRemove) removeItem(horizontal, c);
  for (const c of vRemove) removeItem(vertical, c);
  return out;
}

// ---------------------------------------------------------------------------------------------
// degenerateDecomposition.py

/** The small slice of networkx.Graph the algorithm needs: insertion-ordered nodes and adjacency. */
class Graph<N> {
  adj = new Map<N, Set<N>>();
  attrs = new Map<N, Record<string, any>>();
  addNode(n: N, attrs: Record<string, any> = {}) {
    if (!this.adj.has(n)) this.adj.set(n, new Set());
    this.attrs.set(n, { ...(this.attrs.get(n) ?? {}), ...attrs });
  }
  hasNode(n: N) { return this.adj.has(n); }
  addEdge(u: N, v: N) {
    this.addNode(u);
    this.addNode(v);
    this.adj.get(u)!.add(v);
    this.adj.get(v)!.add(u);
  }
  hasEdge(u: N, v: N) { return this.adj.get(u)?.has(v) ?? false; }
  nodes() { return [...this.adj.keys()]; }
  edges(): [N, N][] {
    const out: [N, N][] = [];
    const seen = new Set<N>();
    for (const [u, nb] of this.adj) {
      for (const v of nb) if (!seen.has(v)) out.push([u, v]);
      seen.add(u);
    }
    return out;
  }
  /** networkx counts a self-loop twice. */
  degree(n: N) { const nb = this.adj.get(n)!; return nb.size + (nb.has(n) ? 1 : 0); }
}

function* combinations<T>(items: T[], r: number): Generator<T[]> {
  const n = items.length;
  if (r > n) return;
  const idx = Array.from({ length: r }, (_, i) => i);
  yield idx.map((i) => items[i]);
  while (true) {
    let i = r - 1;
    while (i >= 0 && idx[i] === i + n - r) i--;
    if (i < 0) return;
    idx[i]++;
    for (let j = i + 1; j < r; j++) idx[j] = idx[j - 1] + 1;
    yield idx.map((k) => items[k]);
  }
}

function getDegCorners(chord: Chord, dir: number): [Corner, Corner, number, number] {
  const opdir = (dir + 1) % 2;
  const [a, b] = chord;
  if (b.list_index === a.list_index && a.vertex[opdir] !== a.prev!.vertex[opdir]) return [b, a, b.list_index, a.list_index];
  return [a, b, a.list_index, b.list_index];
}

function stageDegDecompGeometry(c: Corner, dir: number): ['next' | 'prev', 'next' | 'prev'] {
  return sameEdge(c[HORVER[dir]], c.next_edge) ? ['next', 'prev'] : ['prev', 'next'];
}

interface MaxSetResult {
  maxSets: Chord[][];
  G: Graph<Chord> | null;
  top: Chord[];
  bottom: Chord[];
  hCounter: number;
  vCounter: number;
}

export function getMaxIndependentSet(horizontal: Chord[], vertical: Chord[], intersections: Intersection[]): MaxSetResult {
  if (intersections.length === 0) return { maxSets: [[...horizontal, ...vertical]], G: null, top: [], bottom: [], hCounter: 0, vCounter: 0 };
  const G = new Graph<Chord>();
  const hz = new Set<Chord>();
  let hCounter = 1, vCounter = 1;
  for (const [h, v] of intersections) {
    hz.add(h);
    if (!G.hasNode(h)) G.addNode(h, { bipartite: 0, label: `H${hCounter++}` });
    if (!G.hasNode(v)) G.addNode(v, { bipartite: 1, label: `V${vCounter++}` });
  }
  for (const [h, v] of intersections) G.addEdge(h, v);
  const top = G.nodes().filter((n) => hz.has(n));
  const bottom = G.nodes().filter((n) => !hz.has(n));
  const combined = [...top, ...bottom];
  const maxSets: Chord[][] = [];
  for (const combo of combinations(combined, Math.max(top.length, bottom.length))) {
    let independent = true;
    for (const [u, v] of combinations(combo, 2)) if (G.hasEdge(u, v)) { independent = false; break; }
    if (independent) maxSets.push([...horizontal, ...vertical, ...combo]);
  }
  return { maxSets, G, top, bottom, hCounter, vCounter };
}

const INK = '#111111';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * One drawing of the bipartite intersection graph per maximum independent set, chosen chords filled.
 * The Lambda drew these with matplotlib; this draws the same layout straight to SVG (base64, as before).
 */
export function generateGraphs(maxSets: Chord[][], G: Graph<Chord> | null, top: Chord[], bottom: Chord[],
  horizontal: Chord[], vertical: Chord[], hCounter: number, vCounter: number): string[] {
  let maxPartLen = Math.max(top.length + horizontal.length, bottom.length + vertical.length) - 1;
  const figures: string[] = [];
  // The Python crashed here when nothing intersected (G was None), so the page got no graphs. Keep that.
  if (maxPartLen < 0 || !G) return figures;

  horizontal.forEach((c, j) => G.addNode(c, { label: `H${hCounter + j}` }));
  vertical.forEach((c, k) => G.addNode(c, { label: `V${vCounter + k}` }));

  const nodes = G.nodes();
  const label = (n: Chord) => G.attrs.get(n)!.label as string;
  maxPartLen = Math.max(1, maxPartLen);
  const step = 9 / maxPartLen;
  let h: number, v: number;
  if (bottom.length > top.length) [h, v] = [((bottom.length - top.length) / 2) * step, 0];
  else if (top.length > bottom.length) [h, v] = [0, ((top.length - bottom.length) / 2) * step];
  else if (top.length === 1 && bottom.length === 1) [h, v] = [4.5, 4.5];
  else [h, v] = [0, 0];

  const pos = new Map<Chord, [number, number]>();
  const labelPos = new Map<Chord, [number, number]>();
  const ordered = nodes.slice().sort((a, b) => parseInt(label(a).slice(1)) - parseInt(label(b).slice(1)));
  for (const n of ordered) {
    if (label(n)[0] === 'H') { pos.set(n, [0.1, h]); labelPos.set(n, [-0.1, h]); h += step; }
    else { pos.set(n, [0.9, v]); labelPos.set(n, [1.1, v]); v += step; }
  }

  // matplotlib figure: 2 x 9 in, xlim(-0.25, 1.25), ylim(-1, 10), in points.
  const W = 144, H = 648;
  const X = (x: number) => ((x + 0.25) / 1.5) * W;
  const Y = (y: number) => H - ((y + 1) / 11) * H;
  const r = Math.sqrt(Math.min(200, 290 - maxPartLen * 15)) / 2;
  const font = Math.min(9, 9.9 - maxPartLen * 0.15);
  const f = (x: number) => x.toFixed(2);

  // Crop to the drawing, like matplotlib's bbox_inches='tight'.
  const ys = [...pos.values()].map(([, y]) => Y(y));
  const pad = r + font;
  const x0 = X(-0.1) - 2 * font, x1 = X(1.1) + 2 * font;
  const y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const vb = `${f(x0)} ${f(y0)} ${f(x1 - x0)} ${f(y1 - y0)}`;

  for (const set of maxSets) {
    const chosen = new Set(set);
    const parts: string[] = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${f(x1 - x0)}pt" height="${f(y1 - y0)}pt" viewBox="${vb}">`);
    for (const [a, b] of G.edges()) {
      const [x1, y1] = pos.get(a)!, [x2, y2] = pos.get(b)!;
      parts.push(`<line x1="${f(X(x1))}" y1="${f(Y(y1))}" x2="${f(X(x2))}" y2="${f(Y(y2))}" stroke="${INK}" stroke-opacity="0.5" stroke-width="1"/>`);
    }
    for (const n of nodes) {
      const [x, y] = pos.get(n)!;
      parts.push(`<circle cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(r)}" fill="${chosen.has(n) ? INK : 'none'}" stroke="${INK}" stroke-width="1"/>`);
    }
    for (const n of nodes) {
      const [x, y] = labelPos.get(n)!;
      parts.push(`<text x="${f(X(x))}" y="${f(Y(y))}" font-family="monospace" font-size="${f(font)}" fill="${INK}" text-anchor="middle" dominant-baseline="central">${esc(label(n))}</text>`);
    }
    parts.push('</svg>');
    figures.push(base64(parts.join('')));
  }
  return figures;
}

function base64(s: string): string {
  if (typeof btoa === 'function') return btoa(s);
  return Buffer.from(s, 'utf8').toString('base64');
}

type InteriorEdge = [Corner, Corner];

export function degenerateDecompose(maxSet: Chord[], cornerLists: CornerList[], interior: InteriorEdge[]): CornerList[] {
  for (const chord of maxSet) {
    const vec = sub(chord[1].vertex, chord[0].vertex);
    const dir = Math.trunc(Math.abs(dot(vec, [0, 1, 0]) / norm(vec)));
    const [a, b, aIndex, bIndex] = getDegCorners(chord, dir);
    const aList = cornerLists[aIndex];
    const [aF, aB] = stageDegDecompGeometry(a, dir);
    const [bF, bB] = stageDegDecompGeometry(b, dir);
    const a0 = a[aB]!, a1 = a[aF]!, a2 = a1[aF]!;
    const b0 = b[bB]!, b1 = b[bF]!, b2 = b1[bF]!;

    const perp = dot(sub(a0.vertex, a.vertex), sub(b0.vertex, b.vertex));
    let aLine: Corner[], bLine: Corner[];
    if (perp / Math.abs(perp) === 1) {
      if (a1 === a.next) { aLine = [a0, a, b]; bLine = [b2, b1, a1]; }
      else { aLine = [a2, a1, b1]; bLine = [b0, b, a]; }
    } else {
      if (a1 === a.next) { aLine = [a0, a, b1]; bLine = [b0, b, a1]; }
      else { aLine = [a2, a1, b]; bLine = [b2, b1, a]; }
    }
    aLine[1].next_edge = edge(aLine[1].vertex, aLine[2].vertex);
    bLine[1].next_edge = edge(bLine[1].vertex, bLine[2].vertex);
    interior.push([aLine[1], aLine[2]]);
    interior.push([bLine[1], bLine[2]]);

    aList.stitch(aLine[0], aLine[1], aLine[2], false);
    aList.head = aLine[0];
    aList.tail = aLine[0].prev;
    aList.stitch(bLine[0], bLine[1], bLine[2], false);
    a.concave = false;
    b.concave = false;
    aList.updateState(aIndex);
    if (bIndex === aIndex) {
      const bList = new CornerList();
      bList.head = bLine[0];
      bList.tail = bLine[0].prev;
      bList.updateState(cornerLists.length);
      cornerLists.push(bList);
    } else {
      cornerLists.splice(bIndex, 1);
    }
  }
  return cornerLists;
}

// ---------------------------------------------------------------------------------------------
// nondegenerateDecomposition.py

function extendCurve(c: Corner, cornerLists: CornerList[], dir: number) {
  const extendPoint = sameEdge(c[HORVER[dir]], c.next_edge) ? c.next!.vertex : c.prev!.vertex;
  const vect = sub(c.vertex, extendPoint);
  const oper = sum(vect) < 0 ? lt : gt;
  const { intersectionCorner, extLength, intersectionList } = sortTransverseSegments(c, cornerLists, dir, oper);
  const n = norm(vect);
  const end = c.vertex.map((x, i) => x + (vect[i] / n) * extLength!);
  return { chord: edge(c.vertex, end), intersectionCorner: intersectionCorner!, intersectionList: intersectionList! };
}

const isPair = (e: InteriorEdge, p: Corner, q: Corner) => (e[0] === p && e[1] === q) || (e[0] === q && e[1] === p);

function doPartition(ext: Corner, chord: Edge, ic: Corner, intersectionList: number, cornerLists: CornerList[], dir: number, interior: InteriorEdge[]) {
  const aList = cornerLists[0];
  const iv = chord[1];
  const ie = ic.next_edge;
  const endpts = [ie[0], ie[1]];
  const ray = ext[HORVER[dir]];
  const aSeg = sameEdge(ray, ext.next_edge) ? edge(chord[0], ext.next!.vertex) : edge(chord[0], ext.prev!.vertex);
  let shard: [Edge, Edge] = [edge(iv, endpts[0]), edge(iv, endpts[1])];
  if (vkey(shard[0][1]) !== vkey(ic.next!.vertex)) shard = [shard[1], shard[0]];

  let aCorner: Corner, aPrev: Corner, aNext: Corner, bCorner: Corner, bPrev: Corner, bNext: Corner;
  if (sameEdge(ray, ext.prev_edge)) {
    aCorner = new Corner(aSeg, iv, shard[0]);
    aPrev = ext.prev!;
    aNext = ic.next!;
    bCorner = new Corner(shard[1], iv, chord);
    bPrev = ic;
    bNext = ext;
    for (let i = 0; i < interior.length; i++) if (isPair(interior[i], ext, aPrev)) { interior.splice(i, 1); break; }
    interior.push([aPrev, aCorner]);
    interior.push([bCorner, bNext]);
    for (let i = 0; i < interior.length; i++) {
      if (isPair(interior[i], ic, ic.next!)) {
        interior.splice(i, 1);
        interior.push([aCorner, aNext]);
        interior.push([bPrev, bCorner]);
        break;
      }
    }
  } else if (sameEdge(ray, ext.next_edge)) {
    aCorner = new Corner(shard[1], iv, aSeg);
    aPrev = ic;
    aNext = ext.next!;
    bCorner = new Corner(chord, iv, shard[0]);
    bPrev = ext;
    bNext = ic.next!;
    for (let i = 0; i < interior.length; i++) if (isPair(interior[i], ext, aNext)) { interior.splice(i, 1); break; }
    interior.push([aCorner, aNext]);
    interior.push([bPrev, bCorner]);
    for (let i = 0; i < interior.length; i++) {
      if (isPair(interior[i], ic, ic.next!)) {
        interior.splice(i, 1);
        interior.push([aPrev, aCorner]);
        interior.push([bCorner, bNext]);
        break;
      }
    }
  } else {
    throw new Error('Extension ray is neither leg of the corner');
  }

  aList.stitch(aPrev, aCorner, aNext, true);
  aList.head = aCorner;
  aList.tail = aPrev;
  aList.stitch(bPrev, bCorner, bNext, true);
  ext.concave = false;
  aList.updateState(aPrev.list_index);

  if (intersectionList === 0) {
    const bList = new CornerList();
    bList.head = bCorner;
    bList.tail = bPrev;
    bList.updateState(intersectionList);
    cornerLists.push(bList);
  } else {
    cornerLists.splice(intersectionList, 1);
  }
  return cornerLists;
}

export function nondegenerateDecompose(pattern: number[], concave: Corner[], cornerLists: CornerList[], regions: Vertex[][], k: number, interior: InteriorEdge[]) {
  // The Python recursed once per cut; a loop does the same without the stack limit.
  for (let guard = 0; guard < 10000; guard++) {
    let ext: Corner | null = null;
    for (let i = 0; i < cornerLists.length; i++) {
      if (cornerLists[i].concave_count > 0 && ext === null) {
        let cur = cornerLists[i].head!;
        while (!cur.concave) cur = cur.next!;
        cornerLists.unshift(cornerLists.splice(i, 1)[0]);
        ext = cur;
      }
    }
    if (cornerLists.every((l) => l.length <= k)) {
      cornerLists.forEach((l, i) => {
        l.updateState(i);
        regions.push(l.iterLoop().vertices);
      });
      return;
    }
    if (!ext) throw new Error('Partition did not converge');
    const dir = pattern[concave.indexOf(ext)];
    const { chord, intersectionCorner, intersectionList } = extendCurve(ext, cornerLists, dir);
    cornerLists = doPartition(ext, chord, intersectionCorner, intersectionList, cornerLists, dir, interior);
  }
  throw new Error('Partition did not converge');
}

// ---------------------------------------------------------------------------------------------
// min-rect-partition.py: the two calls the page makes, with the state the Lambda kept between them.

interface DegPartition {
  set: CornerList[];
  concave_corners: Corner[];
  dir_patterns: number[][];
  interior_edges: InteriorEdge[];
}

let cornerLists: CornerList[] | null = null;
let K = 0;
let maxSets: Chord[][] = [];
let degPartitions: Record<number, DegPartition> = {};

export interface StageInput { crvPoints: Vertex[][]; k: number }
export interface StageResult { bipartite_figures: string[]; setLength: number }

export function stagePartitioning(input: StageInput): StageResult {
  degPartitions = {};
  K = input.k;
  cornerLists = digestCurves(input.crvPoints);
  const concave = findConcaveVertices(cornerLists);
  const horizontal = findColinearVertices(cornerLists, concave.slice(), 0);
  const vertical = findColinearVertices(cornerLists, concave, 1);
  const intersections = findIntersections(horizontal, vertical);
  const r = getMaxIndependentSet(horizontal, vertical, intersections);
  maxSets = r.maxSets;
  const bipartite_figures = generateGraphs(maxSets, r.G, r.top, r.bottom, horizontal, vertical, r.hCounter, r.vCounter);
  return { bipartite_figures, setLength: maxSets.length };
}

/** itertools.product([0, 1], repeat=n), in the same order. */
function dirPatterns(n: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < 2 ** n; i++) out.push(Array.from({ length: n }, (_, b) => (i >> (n - 1 - b)) & 1));
  return out;
}

function findOverlapping(edges: Map<number, InteriorEdge[]>, G: Graph<number>, coor: number) {
  for (const colinear of edges.values()) {
    for (let i = 0; i < colinear.length - 1; i++) {
      const outer = colinear[i];
      const ub = Math.max(outer[0].vertex[coor], outer[1].vertex[coor]);
      const lb = Math.min(outer[0].vertex[coor], outer[1].vertex[coor]);
      for (let j = i + 1; j < colinear.length; j++) {
        const inner = colinear[j];
        const iub = Math.max(inner[0].vertex[coor], inner[1].vertex[coor]);
        const ilb = Math.min(inner[0].vertex[coor], inner[1].vertex[coor]);
        if (lb <= iub && ilb <= ub) G.addEdge(outer[1].list_index, inner[0].list_index);
      }
    }
  }
}

function findNeighbors(interior: InteriorEdge[], G: Graph<number>) {
  const horizontal = new Map<number, InteriorEdge[]>(), vertical = new Map<number, InteriorEdge[]>();
  for (const e of interior) {
    const [m, key] = e[0].vertex[0] === e[1].vertex[0] ? [vertical, e[0].vertex[0]] : [horizontal, e[0].vertex[1]];
    if (!m.has(key)) m.set(key, []);
    m.get(key)!.push(e);
  }
  findOverlapping(horizontal, G, 0);
  findOverlapping(vertical, G, 1);
}

/** networkx.greedy_color with the default largest_first strategy. */
function greedyColor(G: Graph<number>): Record<number, number> {
  const order = G.nodes().map((n, i) => ({ n, i, d: G.degree(n) })).sort((a, b) => b.d - a.d || a.i - b.i).map((x) => x.n);
  const colors: Record<number, number> = {};
  for (const u of order) {
    const used = new Set<number>();
    for (const v of G.adj.get(u)!) if (v in colors) used.add(colors[v]);
    let c = 0;
    while (used.has(c)) c++;
    colors[u] = c;
  }
  return colors;
}

export interface PartitionResult {
  regions: Vertex[][];
  k: number;
  numNonDegParts: number[][];
  colors: Record<number, number>;
}

export function getPartition(input: { degSetIndex: number; index: number }): PartitionResult {
  if (!cornerLists) throw new Error('stagePartitioning must run first');
  const { degSetIndex, index } = input;
  if (!(degSetIndex in degPartitions)) {
    const interior: InteriorEdge[] = [];
    const conv = new Map<Corner, Corner>();
    const degLists = cornerLists.map((l) => l.copyList(conv));
    const maxSet = maxSets[degSetIndex].map(([a, b]) => [conv.get(a)!, conv.get(b)!] as Chord);
    const basis = degenerateDecompose(maxSet, degLists, interior);
    const concave = concaveCorners(basis);
    degPartitions[degSetIndex] = { set: basis, concave_corners: concave, dir_patterns: dirPatterns(concave.length), interior_edges: interior };
  }

  const deg = degPartitions[degSetIndex];
  const conv = new Map<Corner, Corner>();
  const lists = deg.set.map((l, i) => { l.updateState(i); return l.copyList(conv); });
  const interior = deg.interior_edges.map(([a, b]) => [conv.get(a)!, conv.get(b)!] as InteriorEdge);
  const concave = deg.concave_corners.map((c) => conv.get(c)!);
  const regions: Vertex[][] = [];
  nondegenerateDecompose(deg.dir_patterns[index], concave, lists, regions, K, interior);

  const G = new Graph<number>();
  for (let i = 0; i < lists.length; i++) G.addNode(i);
  findNeighbors(interior, G);
  return { regions, k: K, numNonDegParts: deg.dir_patterns, colors: greedyColor(G) };
}
