import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bake, markLive } from './bake';
import { BULB, GLASS, UNIT_FLOOR, ball, box, cyl, keep, mat, rbox } from './kit';
import type { Lane } from './traffic';

/** 자동차 — 옆모습 윤곽을 밀어내 만든 곡선 차체. 앞은 +x */
export const CAR_COLORS = ['#a8322f', '#3f5f8c', '#c9a24a', '#e6e6e2', '#4b6b58', '#6d6f78', '#23262c'];
export interface Car extends Lane { obj: THREE.Group }

const SHAPES = new Map<string, THREE.BufferGeometry>();
/** 옆모습을 폭 w 로 밀어낸다. lean 만큼 위로 갈수록 좁아진다 */
function slab(key: string, draw: (s: THREE.Shape) => void, w: number, bevel: number, lean?: [from: number, k: number]) {
  let g = SHAPES.get(key);
  if (g) return g;
  const s = new THREE.Shape();
  draw(s);
  const e = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 5 });
  e.translate(0, 0, -(w - bevel * 2) / 2);
  if (lean) {
    const p = e.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - Math.max(0, p.getY(i) - lean[0]) * lean[1]));
  }
  g = keep(toCreasedNormals(e, 0.7));
  SHAPES.set(key, g);
  return g;
}

const ARCH = 0.118;
function sedanBody(s: THREE.Shape) {
  s.moveTo(-0.475, 0.12);
  for (const x of [-0.29, 0.29]) { s.lineTo(x - ARCH, 0.1); s.absarc(x, 0.1, ARCH, Math.PI, 0, true); }
  s.lineTo(0.47, 0.12);
  s.quadraticCurveTo(0.5, 0.2, 0.465, 0.265);
  s.quadraticCurveTo(0.36, 0.33, 0.2, 0.345);
  s.lineTo(-0.36, 0.36);
  s.quadraticCurveTo(-0.47, 0.35, -0.485, 0.29);
  s.quadraticCurveTo(-0.5, 0.2, -0.475, 0.12);
}
function sedanCabin(s: THREE.Shape) {
  s.moveTo(-0.4, 0.33);
  s.quadraticCurveTo(-0.29, 0.5, -0.2, 0.52);
  s.quadraticCurveTo(-0.08, 0.54, 0.03, 0.515);
  s.quadraticCurveTo(0.12, 0.48, 0.24, 0.33);
  s.lineTo(-0.4, 0.33);
}
function sedanRoof(s: THREE.Shape) {
  s.moveTo(-0.27, 0.495);
  s.quadraticCurveTo(-0.2, 0.545, -0.08, 0.55);
  s.quadraticCurveTo(0.03, 0.545, 0.085, 0.495);
  s.quadraticCurveTo(0, 0.525, -0.08, 0.525);
  s.quadraticCurveTo(-0.2, 0.525, -0.27, 0.495);
}

function wheel(g: THREE.Object3D, x: number, z: number, r: number) {
  const side = Math.sign(z);
  for (const [q, w, m, dz] of [[r, 0.085, mat('#1b1c1f'), 0], [r * 0.62, 0.09, mat('#b9bec6', 'none', true), 0.003], [r * 0.2, 0.098, mat('#5a5f68'), 0.004]] as const) {
    const c = cyl(g, q, w, m, x, 0, z + side * dz);
    c.rotation.x = Math.PI / 2;
    c.position.y = r + 0.005;
  }
}

export function makeCar(color: string, bus = false): THREE.Group {
  const g = new THREE.Group();
  const paint = mat(color, 'none', true);
  const trim = mat('#2b2e34');
  const L = bus ? 1.9 : 0.95;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (bus) {
    rbox(g, L, 0.6, 0.54, paint, 0, 0.12, 0, true, 0.07);
    rbox(g, L - 0.14, 0.05, 0.44, mat('#e9e9e4', 'none', true), 0, 0.7, 0, true, 0.02);
    box(g, L - 0.24, 0.23, 0.552, GLASS, -0.03, 0.4, 0, false);
    box(g, L + 0.008, 0.27, 0.42, GLASS, 0, 0.37, 0, false);
    for (let i = 0; i < 6; i++) box(g, 0.025, 0.24, 0.558, paint, -0.66 + i * 0.27, 0.395, 0, false);
    box(g, L - 0.1, 0.045, 0.548, mat('#f2f0e8'), 0, 0.3, 0, false);
    box(g, L - 0.04, 0.05, 0.5, trim, 0, 0.09, 0, false);
    for (const x of [-0.6, 0.6]) for (const z of [-0.235, 0.235]) wheel(g, x, z, 0.115);
  } else {
    add(slab('body', sedanBody, 0.48, 0.035), paint);
    add(slab('cabin', sedanCabin, 0.43, 0.02, [0.33, 0.95]), GLASS);
    add(slab('roof', sedanRoof, 0.365, 0.008), paint);
    /* 창 사이 기둥과 문 줄 */
    for (const s of [-1, 1]) {
      const p = box(g, 0.022, 0.2, 0.014, paint, -0.07, 0.335, s * 0.194, false);
      p.rotation.x = -s * 0.19;
      for (const x of [-0.07, 0.14]) box(g, 0.006, 0.18, 0.004, trim, x, 0.15, s * 0.2405, false);
      box(g, 0.05, 0.012, 0.012, mat('#c4c8ce', 'none', true), -0.13, 0.285, s * 0.242, false);
      rbox(g, 0.035, 0.035, 0.05, paint, 0.16, 0.345, s * 0.235, false);
    }
    box(g, 0.9, 0.035, 0.42, trim, 0, 0.085, 0, false);
    for (const x of [-0.29, 0.29]) for (const z of [-0.2, 0.2]) wheel(g, x, z, 0.098);
  }
  const fy = bus ? 0.22 : 0.245, fz = bus ? 0.19 : 0.165, front = bus ? L / 2 - 0.008 : 0.462;
  for (const s of [-1, 1]) {
    ball(g, 0.045, BULB, front, fy, s * fz).scale.set(0.045, 0.055, 0.1);
    ball(g, 0.045, mat('#b3201c'), -(bus ? L / 2 - 0.008 : 0.474), fy + 0.04, s * fz).scale.set(0.035, 0.06, 0.1);
    box(g, 0.012, 0.045, 0.15, mat('#f2f2ee'), s * (L / 2 + 0.006), 0.155, 0, false);
  }
  box(g, 0.02, 0.05, 0.2, trim, front + 0.012, fy - 0.03, 0, false);
  bake(g);
  return markLive(g);
}

/** 전조등이 비추는 길 */
export function headlight(g: THREE.Group, pool: THREE.Material, L: number) {
  const beam = new THREE.Mesh(UNIT_FLOOR, pool);
  beam.scale.set(2.2, 1, 1.1);
  beam.position.set(L / 2 + 0.95, 0.11, 0);
  g.add(beam);
}
