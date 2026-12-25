import * as THREE from "three";

// A simplified six-axis arm, drawn as a ghost. Dimensions in meters, close to
// a large KUKA Quantec. The links are placed by inverse kinematics from the
// tool center point, with the tool always facing along +z.
const SHOULDER = { height: 0.75, forward: 0.35 };
const UPPER_ARM = 1.25;
const FOREARM = 1.5;
const HAND = 0.3;

const SCALE = 1.54; // scene units per meter
const BASE = new THREE.Vector3(0, -1.55 * SCALE, -1.95 * SCALE);

export interface Robot {
  object: THREE.Group;
  reach(tcp: THREE.Vector3): void;
  dispose(): void;
}

export function createRobot(): Robot {
  const skin = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false });
  const edge = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false });
  const geometries: THREE.BufferGeometry[] = [];

  function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    const edges = new THREE.EdgesGeometry(geometry, 25);
    const mesh = new THREE.Mesh(geometry, skin);
    mesh.add(new THREE.LineSegments(edges, edge));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    geometries.push(geometry, edges);
  }

  const upright = (r1: number, r2: number, length: number) => new THREE.CylinderGeometry(r2, r1, length, 40);
  const across = (r: number, length: number) => new THREE.CylinderGeometry(r, r, length, 40).rotateZ(Math.PI / 2);
  const along = (r1: number, r2: number, length: number) =>
    new THREE.CylinderGeometry(r2, r1, length, 32).rotateX(Math.PI / 2).translate(0, 0, length / 2);

  // A beam along +z that narrows from one end to the other.
  function beam(width: number, from: number, to: number, length: number) {
    const geometry = new THREE.BoxGeometry(width, 1, length).translate(0, 0, length / 2);
    const p = geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (p.getZ(i) > length / 2 ? to : from));
    return geometry;
  }

  const object = new THREE.Group();
  object.position.copy(BASE);
  object.scale.setScalar(SCALE);

  part(object, upright(0.42, 0.36, 0.3), 0, 0.15, 0);

  const turntable = new THREE.Group();
  part(turntable, upright(0.4, 0.4, 0.1), 0, 0.36, 0);
  part(turntable, new THREE.BoxGeometry(0.42, 0.42, 0.6), 0, 0.6, 0.12);
  part(turntable, across(0.26, 0.56), 0, SHOULDER.height, SHOULDER.forward);
  object.add(turntable);

  const upperArm = new THREE.Group();
  upperArm.position.set(0, SHOULDER.height, SHOULDER.forward);
  part(upperArm, beam(0.24, 0.42, 0.3, UPPER_ARM));
  turntable.add(upperArm);

  const forearm = new THREE.Group();
  part(forearm, across(0.21, 0.46));
  part(forearm, beam(0.3, 0.3, 0.36, 0.4), 0, 0, -0.4);
  part(forearm, along(0.17, 0.11, FOREARM - 0.1));
  turntable.add(forearm);

  const hand = new THREE.Group();
  part(hand, across(0.12, 0.26));
  part(hand, along(0.08, 0.08, HAND - 0.03));
  part(hand, along(0.12, 0.12, 0.03), 0, 0, HAND - 0.03);
  object.add(hand);

  function reach(tcp: THREE.Vector3) {
    const wrist = tcp.clone().sub(BASE).divideScalar(SCALE);
    wrist.z -= HAND;
    hand.position.copy(wrist);
    turntable.rotation.y = Math.atan2(wrist.x, wrist.z);

    const forward = Math.hypot(wrist.x, wrist.z) - SHOULDER.forward;
    const up = wrist.y - SHOULDER.height;
    const distance = Math.hypot(forward, up);
    const bend = (UPPER_ARM ** 2 + distance ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * distance);
    const lift = Math.atan2(up, forward) + Math.acos(THREE.MathUtils.clamp(bend, -1, 1));
    const elbowForward = UPPER_ARM * Math.cos(lift);
    const elbowUp = UPPER_ARM * Math.sin(lift);

    upperArm.rotation.x = -lift;
    forearm.position.set(0, SHOULDER.height + elbowUp, SHOULDER.forward + elbowForward);
    forearm.rotation.x = -Math.atan2(up - elbowUp, forward - elbowForward);
  }

  return {
    object,
    reach,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      skin.dispose();
      edge.dispose();
    },
  };
}
