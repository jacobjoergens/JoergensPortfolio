import * as THREE from "three";

// KUKA KR 30 HA, drawn as a ghost. Mesh and joint positions come from the
// Virtual Robot plugin for Grasshopper (ICD), simplified for the web.
// Robot coordinates are in meters: x forward, y left, z up, with the mesh
// stored in the pose A1-A6 = 0, -90, 90, 0, 0, 0.
const MODEL = "/models/kuka-kr30ha.bin";
const UNIT = 0.0001; // the file stores tenths of a millimeter
const PIVOTS = [
  [0, 0, 0],
  [0.35, 0, 0.815],
  [0.35, 0, 1.665],
  [0.815, 0, 1.81],
  [1.17, 0, 1.81],
  [1.34, 0, 1.81],
];
const UPPER_ARM = 0.85;
const FOREARM = Math.hypot(0.82, 0.145);
const FOREARM_REST = Math.atan2(0.145, 0.82);
const FLANGE = 0.17;

const SCALE = 2.13; // scene units per meter
const BASE = new THREE.Vector3(0, -1.13 * SCALE, -1.3 * SCALE);

// Denser towards the silhouette, like a ghosted view in Rhino.
const ghost = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vView = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        gl_FragColor = vec4(vec3(0.85), 0.12 + 0.5 * pow(1.0 - facing, 1.6));
      }`,
  });

export interface Robot {
  object: THREE.Group;
  // Loads the mesh the first time it is needed.
  load(): void;
  // Puts the flange at `tcp`, facing along +z and turned by `turn`.
  reach(tcp: THREE.Vector3, turn: number): void;
  dispose(): void;
}

export function createRobot(): Robot {
  const object = new THREE.Group();
  // Robot x, y, z are scene z, x, y.
  object.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))
  );
  object.position.copy(BASE);
  object.scale.setScalar(SCALE);

  // A chain of joints, each sitting at its pivot.
  const joints: THREE.Group[] = [];
  PIVOTS.forEach((pivot, i) => {
    const joint = new THREE.Group();
    const parent = i ? PIVOTS[i - 1] : [0, 0, 0];
    joint.position.set(pivot[0] - parent[0], pivot[1] - parent[1], pivot[2] - parent[2]);
    (i ? joints[i - 1] : object).add(joint);
    joints.push(joint);
  });

  const skin = ghost();
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const line = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24, depthWrite: false });
  const geometries: THREE.BufferGeometry[] = [];
  let disposed = false;
  let loading = false;

  function addLink(parent: THREE.Object3D, pivot: number[], positions: Int16Array, index: Uint16Array) {
    const points = new Float32Array(positions.length);
    for (let i = 0; i < points.length; i++) points[i] = positions[i] * UNIT - pivot[i % 3];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    const edges = new THREE.EdgesGeometry(geometry, 40);
    geometries.push(geometry, edges);

    // The depth pass hides the robot's own far side. It runs after the lights
    // are drawn, so they still show through.
    const passes = [new THREE.Mesh(geometry, depth), new THREE.Mesh(geometry, skin), new THREE.LineSegments(edges, line)];
    passes.forEach((pass, i) => {
      pass.renderOrder = 10 + i;
      parent.add(pass);
    });
  }

  async function load() {
    if (loading) return;
    loading = true;
    const response = await fetch(MODEL);
    if (!response.ok) {
      loading = false;
      return;
    }
    const data = await response.arrayBuffer();
    if (disposed) return;
    // Header: vertex and triangle counts of the base and the six links.
    const counts = new Uint32Array(data, 0, 14);
    let at = counts.byteLength;
    const vertices: Int16Array[] = [];
    for (let i = 0; i < 7; i++) {
      vertices.push(new Int16Array(data, at, counts[i * 2] * 3));
      at += vertices[i].byteLength;
    }
    for (let i = 0; i < 7; i++) {
      const index = new Uint16Array(data, at, counts[i * 2 + 1] * 3);
      at += index.byteLength;
      if (i === 0) addLink(object, [0, 0, 0], vertices[i], index);
      else addLink(joints[i - 1], PIVOTS[i - 1], vertices[i], index);
    }
  }

  const arm = new THREE.Matrix4();
  const spin = new THREE.Matrix4();

  function reach(tcp: THREE.Vector3, turn: number) {
    // Wrist center, in robot coordinates.
    const x = (tcp.z - BASE.z) / SCALE - FLANGE;
    const y = (tcp.x - BASE.x) / SCALE;
    const z = (tcp.y - BASE.y) / SCALE;

    const a1 = Math.atan2(y, x);
    const forward = Math.hypot(x, y) - PIVOTS[1][0];
    const up = z - PIVOTS[1][2];
    const distance = Math.hypot(forward, up);
    const bend = (UPPER_ARM ** 2 + distance ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * distance);
    const lift = Math.atan2(up, forward) + Math.acos(THREE.MathUtils.clamp(bend, -1, 1));
    const a2 = Math.PI / 2 - lift;
    const slope = Math.atan2(up - UPPER_ARM * Math.sin(lift), forward - UPPER_ARM * Math.cos(lift));
    const a3 = FOREARM_REST - slope - a2;

    // What is left for the wrist, as turns about x, y and x again.
    arm.makeRotationZ(a1).multiply(spin.makeRotationY(a2 + a3)).transpose();
    const m = arm.elements; // column major
    const side = m[2] <= 0 ? 1 : -1; // the solution that keeps A4 small
    const a4 = Math.atan2(side * m[1], -side * m[2]);
    const a5 = side * Math.acos(THREE.MathUtils.clamp(m[0], -1, 1));
    const a6 = Math.atan2(side * m[4], side * m[8]) + turn;

    joints[0].rotation.z = a1;
    joints[1].rotation.y = a2;
    joints[2].rotation.y = a3;
    joints[3].rotation.x = a4;
    joints[4].rotation.y = a5;
    joints[5].rotation.x = a6;
  }

  return {
    object,
    load,
    reach,
    dispose() {
      disposed = true;
      for (const geometry of geometries) geometry.dispose();
      skin.dispose();
      depth.dispose();
      line.dispose();
    },
  };
}
