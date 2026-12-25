// The minimal-area rotor of a regular n-gon: a convex curve that turns
// inside the polygon while touching all n sides.
//
// Its radius of curvature is piecewise constant. Going once around, the
// pattern of n values
//     R_j = r (1 + cos(a_j) / cos(pi/n)),   a_j = -pi + pi/n + 2 pi j / n
// repeats n - 1 times, each value over an angle of 2 pi / (n (n-1)). The first
// and last values are 0, so the curve has n - 1 corners joined by circular
// arcs. n = 3 gives the two-arc lens and n = 4 the Reuleaux triangle.
//
// See T. Bayen, "Analytical Parameterization of Rotors and Proof of a Goldberg
// Conjecture by Optimal Control Theory", SIAM J. Control Optim. 47 (2009).

export type Vec2 = [number, number];

interface Arc {
  from: number; // normal angle where the arc starts
  radius: number; // 0 for a corner
  center: Vec2;
}

export interface Rotor {
  sides: number;
  corners: number;
  inradius: number;
  arcs: Arc[];
}

const TAU = Math.PI * 2;

// A corner points straight up when the rotor is not turned.
export function createRotor(sides: number, inradius = 1): Rotor {
  const corners = sides - 1;
  const step = TAU / (sides * corners);
  const start = Math.PI / 2 - step;
  const arcs: Arc[] = [];
  let point: Vec2 = [0, 0];

  for (let i = 0; i < sides * corners; i++) {
    const j = i % sides;
    const from = start + i * step;
    const isCorner = j === 0 || j === sides - 1;
    const a = -Math.PI + Math.PI / sides + (TAU * j) / sides;
    const radius = isCorner ? 0 : inradius * (1 + Math.cos(a) / Math.cos(Math.PI / sides));
    const center: Vec2 = [point[0] - radius * Math.cos(from), point[1] - radius * Math.sin(from)];
    arcs.push({ from, radius, center });
    point = [center[0] + radius * Math.cos(from + step), center[1] + radius * Math.sin(from + step)];
  }

  // Move the center of symmetry, the mean of the corners, to the origin.
  let cx = 0;
  let cy = 0;
  for (let k = 0; k < corners; k++) {
    cx += arcs[k * sides].center[0] / corners;
    cy += arcs[k * sides].center[1] / corners;
  }
  for (const arc of arcs) arc.center = [arc.center[0] - cx, arc.center[1] - cy];

  return { sides, corners, inradius, arcs };
}

function arcAt(rotor: Rotor, angle: number): Arc {
  const { arcs } = rotor;
  const turn = (((angle - arcs[0].from) % TAU) + TAU) % TAU;
  return arcs[Math.min(arcs.length - 1, Math.floor((turn / TAU) * arcs.length))];
}

// Boundary point whose outward normal points along `angle`.
export function boundaryPoint(rotor: Rotor, angle: number): Vec2 {
  const { center, radius } = arcAt(rotor, angle);
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
}

// Distance from the origin to the tangent line with normal `angle`.
export function support(rotor: Rotor, angle: number): number {
  const { center, radius } = arcAt(rotor, angle);
  return center[0] * Math.cos(angle) + center[1] * Math.sin(angle) + radius;
}

// Direction of the normal of polygon side j. Side 0 is the flat base.
export function sideNormal(sides: number, j: number): number {
  return -Math.PI / 2 + (TAU * j) / sides;
}

// Where the rotor's center has to be, turned by `turn`, to touch every side.
export function centerAt(rotor: Rotor, turn: number): Vec2 {
  const { sides, inradius } = rotor;
  let x = 0;
  let y = 0;
  for (let j = 0; j < sides; j++) {
    const normal = sideNormal(sides, j);
    const gap = inradius - support(rotor, normal - turn);
    x += (2 / sides) * gap * Math.cos(normal);
    y += (2 / sides) * gap * Math.sin(normal);
  }
  return [x, y];
}

export function place(point: Vec2, turn: number, center: Vec2): Vec2 {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [center[0] + point[0] * c - point[1] * s, center[1] + point[0] * s + point[1] * c];
}

export function polygon(sides: number, inradius = 1): Vec2[] {
  const radius = inradius / Math.cos(Math.PI / sides);
  return Array.from({ length: sides }, (_, j): Vec2 => {
    const a = sideNormal(sides, j) + Math.PI / sides;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
}

export function cornerPoints(rotor: Rotor): Vec2[] {
  return Array.from({ length: rotor.corners }, (_, k) => rotor.arcs[k * rotor.sides].center);
}

// Closed outline, starting at the top corner.
export function outline(rotor: Rotor, perArc = 24): Vec2[] {
  const step = TAU / rotor.arcs.length;
  const points: Vec2[] = [];
  for (const { from, radius, center } of rotor.arcs) {
    const count = radius === 0 ? 1 : perArc;
    for (let i = 0; i < count; i++) {
      const a = from + (step * i) / count;
      points.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)]);
    }
  }
  return points;
}

// Point at `fraction` of the way along edge k, from one corner to the next.
export function edgePoint(rotor: Rotor, k: number, fraction: number): Vec2 {
  const step = TAU / rotor.arcs.length;
  const edge = rotor.arcs.slice(k * rotor.sides, (k + 1) * rotor.sides);
  const length = edge.reduce((sum, arc) => sum + arc.radius * step, 0);
  let left = fraction * length;
  for (const { from, radius, center } of edge) {
    if (radius > 0 && left <= radius * step) {
      const a = from + left / radius;
      return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)];
    }
    left -= radius * step;
  }
  return edge[edge.length - 1].center;
}
