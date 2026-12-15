import * as THREE from 'three';
import type { Expression } from '../engine';
import { DISTRICTS, PLACES } from '../data';
import { skyColors, type Sky } from '../render';
import { MAP_H, MAP_W, T, type Lot, type TownLayout } from '../towntop';
import type { FieldKey, PlaceId, Stage } from '../types';
import type { Season } from '../world';

/**
 * 3D 꿈마을 — 위에서 내려다본 지도(towntop)의 칸 배치를 그대로 세운다.
 * 모델 파일 없이 상자·기둥·지붕 조각으로 만든 로우폴리 마을이다. 1칸 = 1단위, 칸 (x, y) → 땅 (X, Z).
 */

export const toX = (x: number) => x - MAP_W / 2;
export const toZ = (y: number) => y - MAP_H / 2;
/** 칸 가운데 */
export const tileCenter = (t: { x: number; y: number }) => new THREE.Vector3(toX(t.x + 0.5), 0, toZ(t.y + 0.5));

/* ── 재료 ── */
const MATS = new Map<string, THREE.MeshLambertMaterial>();
export function mat(color: string): THREE.MeshLambertMaterial {
  let m = MATS.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true }); MATS.set(color, m); }
  return m;
}
/** 창문 — 밤에는 불이 켜진다 */
export const WINDOW = new THREE.MeshLambertMaterial({ color: '#a9d4f0', emissive: '#ffd27a', emissiveIntensity: 0, flatShading: true });
/** 가로등 전구 */
export const BULB = new THREE.MeshLambertMaterial({ color: '#fff4d0', emissive: '#ffd27a', emissiveIntensity: 0.2 });
/** 큰 화면(미디어센터) */
export const SCREEN = new THREE.MeshLambertMaterial({ color: '#1a2a4a', emissive: '#5ac8ff', emissiveIntensity: 0.6 });
const HIT = new THREE.MeshBasicMaterial({ visible: false });

/* ── 도형 ── */
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
/** 맞배지붕 — 폭 1(x), 높이 1, 깊이 1(z), 용마루가 x 방향 */
const UNIT_PRISM = (() => {
  const A = [-0.5, 0, -0.5], B = [-0.5, 0, 0.5], C = [-0.5, 1, 0];
  const A2 = [0.5, 0, -0.5], B2 = [0.5, 0, 0.5], C2 = [0.5, 1, 0];
  const tris = [A, B, C, A2, C2, B2, B, B2, C2, B, C2, C, A, C, C2, A, C2, A2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
})();
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const UNIT_CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const UNIT_CONE4 = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
const UNIT_CONE8 = new THREE.ConeGeometry(0.5, 1, 8);
const UNIT_SPHERE = new THREE.IcosahedronGeometry(0.5, 0);
const UNIT_BALL = new THREE.IcosahedronGeometry(0.5, 1);

function put(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, shadow = true) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/** 상자 — y 는 바닥 높이 */
export const box = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) =>
  put(g, UNIT_BOX, m, w, h, d, x, y + h / 2, z, shadow);
const prism = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, alongZ = false) => {
  const mesh = put(g, UNIT_PRISM, m, alongZ ? d : w, h, alongZ ? w : d, x, y, z);
  if (alongZ) mesh.rotation.y = Math.PI / 2;
  return mesh;
};
const cyl = (g: THREE.Object3D, r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg6 = false) =>
  put(g, seg6 ? UNIT_CYL6 : UNIT_CYL, m, r * 2, h, r * 2, x, y + h / 2, z);
const ball = (g: THREE.Object3D, r: number, m: THREE.Material, x: number, y: number, z: number, smooth = false) =>
  put(g, smooth ? UNIT_BALL : UNIT_SPHERE, m, r * 2, r * 2, r * 2, x, y, z);

/** 정면 창문 줄 — 건물 앞면(z = fz) 위에 */
function windows(g: THREE.Object3D, cx: number, fz: number, width: number, cols: number, rows: number, y0: number, floorH: number, skip?: (c: number, r: number) => boolean) {
  const step = width / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (skip?.(c, r)) continue;
      const x = cx - width / 2 + step * (c + 0.5);
      box(g, step * 0.55, floorH * 0.45, 0.06, WINDOW, x, y0 + r * floorH + floorH * 0.3, fz + 0.02, false);
    }
  }
}
const door = (g: THREE.Object3D, cx: number, fz: number, w = 0.7, h = 1.05, color = '#6a4428') => {
  box(g, w + 0.14, h + 0.08, 0.06, mat('#3a2a20'), cx, 0, fz + 0.01, false);
  box(g, w, h, 0.08, mat(color), cx, 0, fz + 0.03, false);
};
/** 처마 밑 간판 띠(장소 색) */
const band = (g: THREE.Object3D, cx: number, fz: number, w: number, y: number, color: string) => box(g, w, 0.34, 0.12, mat(color), cx, y, fz + 0.06);

const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return `#${c.getHexString()}`;
};

/* ── 계절 ── */
const GRASS: Record<Season, string> = { 봄: '#86c96a', 여름: '#5fb04e', 가을: '#b9b35c', 겨울: '#e6edf2' };
const GRASS_FAR: Record<Season, string> = { 봄: '#78b85e', 여름: '#529e44', 가을: '#a8a050', 겨울: '#d6dfe6' };
const LEAVES: Record<Season, string[]> = {
  봄: ['#f5b8cc', '#f7c8d8', '#7cc46a'],
  여름: ['#3f9a4a', '#4aa852', '#368a40'],
  가을: ['#e08a3a', '#d0603a', '#e8b040'],
  겨울: ['#f2f6fa', '#e4eef4', '#5a7a68'],
};

/** 같은 씨앗 → 같은 마을 */
export function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function tree(g: THREE.Object3D, x: number, z: number, season: Season, r: () => number, size = 1) {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  const s = size * (0.85 + r() * 0.35);
  cyl(t, 0.09 * s, 0.55 * s, mat('#7a5232'), 0, 0, 0, true);
  const leaves = LEAVES[season];
  const pine = season === '겨울' ? r() < 0.5 : r() < 0.18;
  if (pine) {
    const c = season === '겨울' ? '#4a6a58' : '#2f7a48';
    put(t, UNIT_CONE8, mat(c), 0.9 * s, 0.8 * s, 0.9 * s, 0, 0.75 * s, 0);
    put(t, UNIT_CONE8, mat(season === '겨울' ? '#f4f8fb' : c), 0.65 * s, 0.6 * s, 0.65 * s, 0, 1.15 * s, 0);
  } else {
    const c = leaves[Math.floor(r() * leaves.length)];
    ball(t, 0.42 * s, mat(c), 0, 0.85 * s, 0);
    ball(t, 0.3 * s, mat(shade(c, 1.08)), 0.2 * s, 1.1 * s, 0.05 * s);
  }
  t.rotation.y = r() * Math.PI;
  t.userData.sway = r() * 6;
  g.add(t);
  return t;
}

/* ── 장소 건물 ── */
interface Spot { cx: number; fz: number; lot: Lot; color: string }

const BUILD: Record<PlaceId, (g: THREE.Group, s: Spot, season: Season, r: () => number) => void> = {
  room(g, { cx, fz, color }) {
    box(g, 4.2, 1.9, 2.8, mat('#f3e3c3'), cx, 0, fz - 1.4);
    prism(g, 4.6, 1.2, 3.3, mat(shade(color, 0.85)), cx, 1.9, fz - 1.4);
    box(g, 0.4, 1.0, 0.4, mat('#a05a3a'), cx + 1.3, 2.2, fz - 1.9);
    windows(g, cx, fz, 3.6, 3, 1, 0.2, 1.5, (c) => c === 1);
    door(g, cx, fz);
    /* 나무 울타리 */
    for (let i = 0; i < 6; i++) box(g, 0.08, 0.36, 0.08, mat('#e8d0a8'), cx - 2.4 + i * 0.2, 0, fz + 0.35, false);
    box(g, 1.1, 0.06, 0.06, mat('#e8d0a8'), cx - 1.9, 0.24, fz + 0.35, false);
  },
  kitchen(g, { cx, fz, color }) {
    box(g, 4.0, 1.8, 2.6, mat('#fff0c8'), cx, 0, fz - 1.3);
    prism(g, 4.4, 1.1, 3.1, mat(shade(color, 0.9)), cx, 1.8, fz - 1.3);
    box(g, 0.45, 1.2, 0.45, mat('#c8c0b8'), cx - 1.2, 2.0, fz - 1.7).userData.chimney = true;
    windows(g, cx, fz, 3.4, 3, 1, 0.2, 1.5, (c) => c === 1);
    /* 줄무늬 차양 */
    for (let i = 0; i < 4; i++) box(g, 0.3, 0.08, 0.6, mat(i % 2 ? '#ffffff' : color), cx + 0.95 + i * 0.3, 1.2, fz + 0.3, false).rotation.x = -0.25;
    door(g, cx - 0.2, fz, 0.7, 1.05, '#9a5a30');
  },
  lang(g, { cx, fz, color }) {
    box(g, 4.4, 2.9, 2.8, mat('#f6f2ea'), cx, 0, fz - 1.4);
    box(g, 4.6, 0.25, 3.0, mat(shade(color, 0.8)), cx, 2.9, fz - 1.4);
    windows(g, cx, fz, 4.0, 4, 2, 0.2, 1.3, (c, rr) => rr === 0 && (c === 1 || c === 2));
    band(g, cx, fz, 3.0, 2.45, color);
    door(g, cx, fz, 0.9, 1.1, '#3a6a9a');
    /* 지붕 위 글자 블록 A·B·C */
    ['#e0505a', '#f0b43c', '#5b8def'].forEach((c, i) => box(g, 0.55, 0.55, 0.55, mat(c), cx - 0.75 + i * 0.75, 3.15, fz - 1.4).rotation.y = (i - 1) * 0.25);
  },
  classroom(g, { cx, fz, color }) {
    box(g, 5.2, 2.6, 2.4, mat('#f0e6d6'), cx, 0, fz - 1.4);
    box(g, 5.4, 0.2, 2.6, mat(shade(color, 0.8)), cx, 2.6, fz - 1.4);
    windows(g, cx, fz, 4.8, 6, 2, 0.15, 1.25, (c, rr) => rr === 0 && (c === 2 || c === 3));
    /* 시계탑 */
    box(g, 1.2, 3.8, 1.2, mat('#e8dcc8'), cx, 0, fz - 1.0);
    put(g, UNIT_CONE4, mat(color), 1.5, 0.9, 1.5, cx, 3.8 + 0.45, fz - 1.0);
    const clock = cyl(g, 0.38, 0.08, mat('#ffffff'), cx, 0, fz - 0.4);
    clock.rotation.x = Math.PI / 2; clock.position.y = 3.1;
    box(g, 0.05, 0.28, 0.04, mat('#2a2230'), cx, 3.08, fz - 0.33, false);
    box(g, 0.22, 0.05, 0.04, mat('#2a2230'), cx + 0.09, 3.1, fz - 0.33, false);
    door(g, cx, fz - 0.4, 0.8, 1.1, '#5a4030');
    /* 국기봉 */
    cyl(g, 0.04, 2.6, mat('#c8c8d0'), cx + 2.4, 0, fz + 0.2, true);
    box(g, 0.5, 0.32, 0.03, mat('#ffffff'), cx + 2.66, 2.2, fz + 0.2, false);
  },
  field(g, { cx, fz, lot }) {
    const w = lot.w - 0.5;
    const d = lot.h - 0.4;
    const cz = fz - d / 2 + 0.3;
    box(g, w, 0.07, d, mat('#c8604a'), cx, 0.02, cz, false);
    box(g, w - 0.7, 0.08, d - 0.7, mat('#4aa84e'), cx, 0.02, cz, false);
    for (let i = 0; i < 5; i++) box(g, (w - 0.7) / 5, 0.085, d - 0.7, mat(i % 2 ? '#52b356' : '#46a04a'), cx - (w - 0.7) / 2 + ((w - 0.7) / 5) * (i + 0.5), 0.02, cz, false);
    const line = mat('#ffffff');
    box(g, 0.05, 0.09, d - 0.9, line, cx, 0.02, cz, false);
    const ring = cyl(g, 0.55, 0.09, line, cx, 0.02, cz);
    ring.scale.set(1.1, 0.09, 1.1);
    cyl(g, 0.48, 0.1, mat('#4aa84e'), cx, 0.02, cz);
    /* 골대 */
    for (const s of [-1, 1]) {
      const gx = cx + s * (w / 2 - 0.55);
      box(g, 0.06, 0.7, 0.06, line, gx, 0, cz - 0.6);
      box(g, 0.06, 0.7, 0.06, line, gx, 0, cz + 0.6);
      box(g, 0.06, 0.06, 1.26, line, gx, 0.7, cz);
    }
    ball(g, 0.12, mat('#ffffff'), cx + 0.5, 0.14, cz + 0.4);
    /* 뒤쪽 관람석 */
    for (let i = 0; i < 3; i++) box(g, w - 1.2, 0.18 * (i + 1), 0.3, mat(i % 2 ? '#5b8def' : '#7aa4f4'), cx, 0, cz - d / 2 - 0.05 - i * 0.3);
  },
  club(g, { cx, fz, color }) {
    box(g, 4.0, 2.0, 2.6, mat('#f4dce8'), cx, 0, fz - 1.3);
    box(g, 4.2, 0.22, 2.8, mat(shade(color, 0.8)), cx, 2.0, fz - 1.3);
    windows(g, cx, fz, 3.6, 3, 1, 0.25, 1.5, (c) => c === 1);
    band(g, cx, fz, 2.4, 1.55, color);
    door(g, cx, fz, 0.8, 1.0, '#6a3050');
    /* 지붕 위 음표 */
    const n = mat('#2a2230');
    box(g, 0.12, 1.1, 0.12, n, cx + 0.9, 2.22, fz - 1.3);
    ball(g, 0.25, n, cx + 0.72, 2.32, fz - 1.3).scale.set(0.6, 0.42, 0.42);
    box(g, 0.45, 0.14, 0.12, n, cx + 1.1, 3.18, fz - 1.3).rotation.z = -0.4;
    put(g, UNIT_BOX, mat('#f0b43c'), 0.9, 0.25, 0.25, cx - 1.0, 2.36, fz - 1.3).rotation.z = 0.5;
  },
  counsel(g, { cx, fz, color }) {
    box(g, 4.0, 2.4, 2.6, mat('#e4f2fa'), cx, 0, fz - 1.3);
    put(g, UNIT_CONE4, mat(shade(color, 0.8)), 4.4 * Math.SQRT1_2 * 1.42, 1.1, 3.0 * 1.0, cx, 2.4 + 0.55, fz - 1.3);
    windows(g, cx, fz, 3.6, 3, 1, 0.35, 1.6, (c) => c === 1);
    door(g, cx, fz, 0.8, 1.1, '#3a6a8a');
    /* 나침반 */
    const c = cyl(g, 0.34, 0.07, mat('#ffffff'), cx, 0, fz + 0.05);
    c.rotation.x = Math.PI / 2; c.position.y = 1.75;
    const nd = put(g, UNIT_CONE4, mat('#e0505a'), 0.12, 0.3, 0.04, cx, 1.86, fz + 0.1, false);
    nd.rotation.y = 0;
  },
  library(g, { cx, fz, color }) {
    box(g, 4.6, 0.18, 3.2, mat('#d8d0c0'), cx, 0, fz - 1.4);
    box(g, 4.4, 0.18, 3.0, mat('#e4dccc'), cx, 0.18, fz - 1.45);
    box(g, 4.0, 2.2, 2.2, mat('#eee6d6'), cx, 0.36, fz - 1.9);
    for (let i = 0; i < 5; i++) cyl(g, 0.15, 2.0, mat('#faf6ee'), cx - 1.7 + i * 0.85, 0.36, fz - 0.55);
    box(g, 4.3, 0.22, 1.0, mat('#f4eee0'), cx, 2.36, fz - 0.75);
    prism(g, 4.4, 0.9, 3.2, mat(shade(color, 0.95)), cx, 2.56, fz - 1.4, true).scale.set(3.2, 0.9, 4.4);
    door(g, cx, fz - 0.8, 0.9, 1.3, '#4a3020');
    windows(g, cx, fz - 0.8, 3.4, 4, 1, 0.55, 1.6, (c) => c === 1 || c === 2);
  },
  park(g, { cx, fz, lot }, season, r) {
    const d = lot.h - 0.3;
    const cz = fz - d / 2 + 0.3;
    box(g, lot.w - 0.3, 0.06, d, mat(season === '겨울' ? '#eef3f6' : '#6cc060'), cx, 0.02, cz, false);
    /* 연못과 분수 */
    const pond = cyl(g, 0.9, 0.07, mat(season === '겨울' ? '#cfe6f2' : '#4aa0d8'), cx - 0.6, 0.03, cz - 0.2);
    pond.scale.set(2.0, 0.07, 1.4);
    cyl(g, 0.18, 0.4, mat('#d8d4cc'), cx - 0.6, 0.05, cz - 0.2);
    ball(g, 0.16, mat('#bfe6ff'), cx - 0.6, 0.55, cz - 0.2).userData.fountain = true;
    /* 길 */
    box(g, 0.6, 0.075, d * 0.6, mat('#e8d8b0'), cx + 1.2, 0.02, cz + d * 0.2, false);
    /* 벤치 */
    for (const bx of [cx + 0.4, cx + 2.0]) {
      box(g, 0.8, 0.08, 0.3, mat('#a06a3a'), bx, 0.28, cz + 1.1);
      box(g, 0.8, 0.25, 0.06, mat('#a06a3a'), bx, 0.36, cz + 1.25);
      box(g, 0.06, 0.28, 0.25, mat('#4a4a50'), bx - 0.32, 0, cz + 1.1);
      box(g, 0.06, 0.28, 0.25, mat('#4a4a50'), bx + 0.32, 0, cz + 1.1);
    }
    tree(g, cx - 2.2, cz - 1.4, season, r, 1.25);
    tree(g, cx + 2.2, cz - 1.5, season, r, 1.15);
    tree(g, cx + 0.8, cz - 1.7, season, r, 1.0);
    tree(g, cx - 2.3, cz + 1.2, season, r, 0.9);
  },
  market(g, { cx, fz }, _s, r) {
    const cols = ['#e0505a', '#f0b43c', '#4aa8c9'];
    for (let i = 0; i < 3; i++) {
      const sx = cx - 1.7 + i * 1.7;
      const sz = fz - 1.2;
      for (const [dx, dz] of [[-0.65, -0.5], [0.65, -0.5], [-0.65, 0.5], [0.65, 0.5]]) box(g, 0.07, 1.35, 0.07, mat('#6a5040'), sx + dx, 0, sz + dz);
      for (let k = 0; k < 4; k++) {
        const a = box(g, 0.36, 0.06, 1.25, mat(k % 2 ? '#ffffff' : cols[i]), sx - 0.54 + k * 0.36, 1.35, sz + 0.06);
        a.rotation.x = -0.28;
      }
      box(g, 1.3, 0.55, 0.8, mat('#b08050'), sx, 0, sz);
      const fruit = ['#e04040', '#f0a020', '#60b040', '#f0d040'];
      for (let k = 0; k < 6; k++) ball(g, 0.11, mat(fruit[Math.floor(r() * fruit.length)]), sx - 0.45 + (k % 3) * 0.45, 0.62, sz - 0.15 + Math.floor(k / 3) * 0.3);
    }
    box(g, 5.0, 1.4, 0.8, mat('#d8c8a8'), cx, 0, fz - 3.2);
  },
  welfare(g, { cx, fz, color }) {
    box(g, 4.4, 2.7, 2.6, mat('#e6f6f0'), cx, 0, fz - 1.4);
    box(g, 4.6, 0.22, 2.8, mat(shade(color, 0.8)), cx, 2.7, fz - 1.4);
    windows(g, cx, fz - 0.1, 4.0, 4, 2, 0.2, 1.25, (c, rr) => rr === 0 && (c === 1 || c === 2));
    door(g, cx, fz - 0.1, 1.0, 1.1, '#3a8a70');
    /* 경사로 */
    box(g, 1.6, 0.12, 0.6, mat('#c8c4bc'), cx + 1.1, 0, fz + 0.2);
    /* 하트 */
    const h = mat('#e85a7a');
    const heart = new THREE.Group();
    heart.position.set(cx, 3.35, fz - 0.4);
    ball(heart, 0.24, h, -0.17, 0.08, 0, true);
    ball(heart, 0.24, h, 0.17, 0.08, 0, true);
    put(heart, UNIT_BOX, h, 0.34, 0.34, 0.3, 0, -0.08, 0).rotation.z = Math.PI / 4;
    heart.userData.spin = true;
    g.add(heart);
  },
  academy(g, { cx, fz, color }) {
    box(g, 4.0, 4.4, 2.6, mat('#d8d0f0'), cx, 0, fz - 1.4);
    box(g, 4.2, 0.2, 2.8, mat(shade(color, 0.7)), cx, 4.4, fz - 1.4);
    windows(g, cx, fz, 3.6, 4, 3, 1.2, 1.05);
    box(g, 3.6, 0.9, 0.08, mat('#bcd8f0'), cx, 0.15, fz + 0.02, false);
    band(g, cx, fz, 3.6, 1.0, color);
    door(g, cx, fz, 1.0, 0.9, '#4a4a6a');
    box(g, 1.6, 0.6, 0.12, mat(color), cx, 4.6, fz - 0.6);
    box(g, 0.8, 0.5, 0.8, mat('#b8b0d0'), cx - 1.1, 4.6, fz - 2.0);
  },
  maker(g, { cx, fz, color }) {
    box(g, 4.4, 1.8, 2.8, mat('#d6eaf0'), cx, 0, fz - 1.4);
    for (let i = 0; i < 3; i++) prism(g, 1.47, 0.8, 2.9, mat(shade(color, 0.85)), cx - 1.47 + i * 1.47, 1.8, fz - 1.4, true).scale.set(2.9, 0.8, 1.47);
    windows(g, cx, fz, 4.0, 4, 1, 0.3, 1.3, (c) => c === 1 || c === 2);
    /* 큰 셔터 문 */
    box(g, 1.5, 1.3, 0.08, mat('#8a96a0'), cx, 0, fz + 0.03, false);
    for (let i = 1; i < 6; i++) box(g, 1.5, 0.03, 0.1, mat('#6a7680'), cx, i * 0.22, fz + 0.04, false);
    /* 톱니바퀴 */
    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.12, 4, 8), mat('#f0b43c'));
    gear.position.set(cx + 1.5, 1.45, fz + 0.1);
    gear.userData.gear = true;
    g.add(gear);
    box(g, 0.35, 1.2, 0.35, mat('#9aa4ac'), cx - 1.7, 1.8, fz - 2.3);
  },
  media(g, { cx, fz, color }) {
    box(g, 4.2, 2.9, 2.8, mat('#f2eeee'), cx, 0, fz - 1.4);
    box(g, 4.4, 0.2, 3.0, mat(shade(color, 0.8)), cx, 2.9, fz - 1.4);
    box(g, 2.6, 1.3, 0.1, mat('#2a2a30'), cx - 0.4, 1.35, fz + 0.03);
    box(g, 2.4, 1.1, 0.06, SCREEN, cx - 0.4, 1.45, fz + 0.09, false);
    windows(g, cx + 1.55, fz, 0.8, 1, 2, 0.3, 1.25);
    door(g, cx + 1.55, fz, 0.7, 1.0, '#7a2a2a');
    /* 위성 접시와 안테나 */
    const dish = put(g, UNIT_CONE8, mat('#e8e8ec'), 0.9, 0.35, 0.9, cx + 1.0, 3.45, fz - 1.6);
    dish.rotation.x = Math.PI * 0.75;
    dish.userData.dish = true;
    cyl(g, 0.04, 1.4, mat('#9aa0a8'), cx - 1.4, 3.1, fz - 1.8, true);
    ball(g, 0.08, mat('#e0505a'), cx - 1.4, 4.55, fz - 1.8).userData.blink = true;
  },
  parttime(g, { cx, fz, color }) {
    box(g, 4.4, 2.0, 2.6, mat('#f4f0e6'), cx, 0, fz - 1.3);
    box(g, 4.6, 0.2, 2.8, mat(shade(color, 0.75)), cx, 2.0, fz - 1.3);
    box(g, 3.4, 1.25, 0.06, WINDOW, cx - 0.4, 0.2, fz + 0.02, false);
    door(g, cx + 1.6, fz, 0.7, 1.1, '#4a6a4a');
    band(g, cx, fz, 4.4, 1.6, '#3cb06a');
    for (let i = 0; i < 7; i++) box(g, 0.5, 0.06, 0.55, mat(i % 2 ? '#ffffff' : '#3cb06a'), cx - 1.5 + i * 0.5, 1.45, fz + 0.3, false).rotation.x = -0.3;
    /* 앞의 파라솔 탁자 */
    cyl(g, 0.03, 0.9, mat('#8a8a90'), cx - 2.6, 0, fz + 0.4, true);
    put(g, UNIT_CONE8, mat('#f0b43c'), 0.9, 0.3, 0.9, cx - 2.6, 1.0, fz + 0.4);
  },
};

/** 아직 열리지 않은 곳 — 앞으로 들어설 건물이 반투명하게 보이고 둘레에 공사 가림막 */
const GHOST = new THREE.MeshLambertMaterial({ color: '#9fd4ff', transparent: true, opacity: 0.22, depthWrite: false, emissive: '#4a9ad8', emissiveIntensity: 0.25 });
const GHOST_LINE = new THREE.LineBasicMaterial({ color: '#e8f6ff', transparent: true, opacity: 0.85 });
const EDGES = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
function construction(g: THREE.Group, spot: Spot, id: PlaceId, season: Season, r: () => number) {
  const { fz, lot } = spot;
  const ghost = new THREE.Group();
  BUILD[id](ghost, spot, season, r);
  /* 설계도처럼 — 옅은 유리 면에 밝은 선 */
  const lines: THREE.LineSegments[] = [];
  ghost.updateMatrixWorld(true);
  ghost.traverse((c) => {
    const m = c as THREE.Mesh;
    c.userData = {};
    if (!m.isMesh) return;
    m.material = GHOST;
    m.castShadow = false;
    m.receiveShadow = false;
    let e = EDGES.get(m.geometry);
    if (!e) { e = new THREE.EdgesGeometry(m.geometry, 30); EDGES.set(m.geometry, e); }
    const l = new THREE.LineSegments(e, GHOST_LINE);
    l.applyMatrix4(m.matrixWorld);
    lines.push(l);
  });
  for (const l of lines) ghost.add(l);
  g.add(ghost);
  /* 가림막 — 앞과 양옆 */
  const x0 = toX(lot.x) + 0.25;
  const x1 = toX(lot.x + lot.w) - 0.25;
  const z0 = toZ(lot.y) + 0.3;
  const z1 = fz + 0.35;
  const n = Math.round((x1 - x0) / 0.5);
  for (let i = 0; i < n; i++) box(g, 0.48, 0.42, 0.05, mat(i % 2 ? '#ffffff' : '#f07a2a'), x0 + 0.25 + i * ((x1 - x0) / n), 0, z1);
  const m = Math.round((z1 - z0) / 0.5);
  for (const x of [x0, x1]) for (let i = 0; i < m; i++) box(g, 0.05, 0.42, 0.48, mat(i % 2 ? '#f07a2a' : '#ffffff'), x, 0, z0 + 0.25 + i * ((z1 - z0) / m));
  for (const x of [x0 + 0.35, x1 - 0.35]) put(g, UNIT_CONE8, mat('#f07a2a'), 0.24, 0.38, 0.24, x, 0.19, z1 + 0.35);
}

/* ── 자동차 ── */
const CAR_COLORS = ['#e0505a', '#4a8ae8', '#f0c040', '#f4f4f4', '#3cb06a', '#8a6cf0', '#2a2e3a'];
export interface Car { obj: THREE.Group; axis: 'x' | 'z'; lane: number; dir: 1 | -1; min: number; max: number; speed: number; at: number }
function makeCar(color: string, bus = false): THREE.Group {
  const g = new THREE.Group();
  const L = bus ? 1.9 : 0.95;
  box(g, L, bus ? 0.55 : 0.3, 0.5, mat(color), 0, 0.1, 0);
  if (bus) {
    box(g, L - 0.1, 0.2, 0.52, WINDOW, 0, 0.38, 0, false);
    box(g, L + 0.02, 0.06, 0.52, mat('#ffffff'), 0, 0.66, 0);
  } else {
    box(g, 0.5, 0.24, 0.44, mat('#e8f0f8'), -0.06, 0.4, 0);
    box(g, 0.52, 0.18, 0.46, WINDOW, -0.06, 0.43, 0, false);
    box(g, 0.48, 0.04, 0.42, mat(color), -0.06, 0.64, 0, false);
  }
  for (const x of [-L * 0.32, L * 0.32]) for (const z of [-0.24, 0.24]) {
    const w = cyl(g, 0.11, 0.08, mat('#22242a'), x, 0, z);
    w.rotation.x = Math.PI / 2;
    w.position.y = 0.11;
  }
  box(g, 0.04, 0.08, 0.1, BULB, L / 2, 0.2, 0.15, false);
  box(g, 0.04, 0.08, 0.1, BULB, L / 2, 0.2, -0.15, false);
  return g;
}

/** 풀밭 결 — 두 가지 초록이 섞인 무늬 */
function grassTexture(base: string, repeat: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = base;
  x.fillRect(0, 0, 128, 128);
  const r = rng(5);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = r() < 0.5 ? shade(base, 0.9) : shade(base, 1.08);
    const s = 1 + Math.floor(r() * 3);
    x.fillRect(Math.floor(r() * 128), Math.floor(r() * 128), s, s);
  }
  for (let i = 0; i < 14; i++) {
    x.fillStyle = shade(base, r() < 0.5 ? 0.95 : 1.04);
    x.globalAlpha = 0.5;
    x.beginPath(); x.arc(r() * 128, r() * 128, 6 + r() * 14, 0, Math.PI * 2); x.fill();
    x.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.magFilter = THREE.NearestFilter;
  return t;
}

/* ── 사람 ── */
const UNIFORM = [
  { shirt: '#f6c445', pants: '#3a4a6a', tie: '' },
  { shirt: '#34497e', pants: '#2a3350', tie: '#c9403f' },
  { shirt: '#2f5c4c', pants: '#2f3a3a', tie: '#d9a53c' },
];
const SKIN = '#ffd9bf';
const STAGE_SCALE = [0.95, 1.08, 1.18];

export interface PersonOpts { hair: string; style: number; stage: Stage; expr: Expression; shirt?: string }

export interface Person {
  g: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  body: THREE.Group;
  height: number;
}

/** 블록 사람 — 머리·몸·팔다리가 상자다(마을과 같은 결) */
export function makePerson(o: PersonOpts): Person {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const u = UNIFORM[o.stage];
  const shirt = mat(o.shirt ?? u.shirt);
  const pants = mat(o.shirt ? '#3a4a6a' : u.pants);
  const skin = mat(SKIN);
  const hair = mat(o.hair);
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.1, 0.36, 0);
    box(leg, 0.15, 0.3, 0.17, pants, 0, -0.36, 0);
    box(leg, 0.16, 0.08, 0.2, mat('#4a3020'), 0, -0.36, 0.01);
    body.add(leg);
    legs.push(leg);
    const arm = new THREE.Group();
    arm.position.set(s * 0.27, 0.74, 0);
    box(arm, 0.11, 0.26, 0.13, shirt, 0, -0.26, 0);
    box(arm, 0.1, 0.1, 0.12, skin, 0, -0.36, 0);
    body.add(arm);
    arms.push(arm);
  }
  box(body, 0.44, 0.42, 0.26, shirt, 0, 0.34, 0);
  if (!o.shirt && u.tie) {
    box(body, 0.2, 0.08, 0.04, mat('#f4f4f8'), 0, 0.68, 0.13, false);
    box(body, 0.07, 0.24, 0.04, mat(u.tie), 0, 0.44, 0.14, false);
  }
  /* 머리 */
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  body.add(head);
  box(head, 0.46, 0.42, 0.42, skin, 0, 0, 0);
  box(head, 0.5, 0.14, 0.46, hair, 0, 0.36, -0.01);
  box(head, 0.5, 0.3, 0.1, hair, 0, 0.12, -0.2);
  box(head, 0.06, 0.18, 0.4, hair, -0.24, 0.22, -0.02);
  box(head, 0.06, 0.18, 0.4, hair, 0.24, 0.22, -0.02);
  box(head, 0.46, 0.06, 0.08, hair, 0, 0.34, 0.2, false);
  if (o.style === 1) {
    box(head, 0.52, 0.5, 0.12, hair, 0, -0.18, -0.2);
    box(head, 0.07, 0.42, 0.3, hair, -0.25, -0.12, -0.04);
    box(head, 0.07, 0.42, 0.3, hair, 0.25, -0.12, -0.04);
  } else if (o.style === 2) {
    ball(head, 0.13, hair, 0, 0.26, -0.3);
    box(head, 0.12, 0.3, 0.12, hair, 0, -0.04, -0.33);
    ball(head, 0.05, mat('#ff6b8a'), 0, 0.3, -0.3);
  }
  face(head, o.expr);
  g.scale.setScalar(STAGE_SCALE[o.stage]);
  return { g, legs, arms, body, height: 1.22 * STAGE_SCALE[o.stage] };
}

function face(head: THREE.Group, expr: Expression) {
  const ink = mat('#2a2230');
  const z = 0.215;
  const tired = expr === 'tired' || expr === 'sick';
  for (const s of [-1, 1]) {
    box(head, 0.07, tired ? 0.025 : 0.09, 0.02, ink, s * 0.1, tired ? 0.18 : 0.15, z, false);
    box(head, 0.07, 0.035, 0.02, mat('#ff9aa8'), s * 0.15, 0.08, z, false);
  }
  const m = mat('#c94a5a');
  if (expr === 'happy') {
    box(head, 0.16, 0.035, 0.02, m, 0, 0.04, z, false);
    box(head, 0.04, 0.035, 0.02, m, -0.09, 0.07, z, false);
    box(head, 0.04, 0.035, 0.02, m, 0.09, 0.07, z, false);
  } else if (expr === 'sad') {
    box(head, 0.12, 0.035, 0.02, m, 0, 0.06, z, false);
    box(head, 0.04, 0.035, 0.02, m, -0.07, 0.03, z, false);
    box(head, 0.04, 0.035, 0.02, m, 0.07, 0.03, z, false);
  } else if (expr === 'sick') {
    box(head, 0.1, 0.05, 0.02, m, 0, 0.04, z, false);
    box(head, 0.3, 0.1, 0.02, mat('#b8d8a0'), 0, 0.27, z, false);
  } else {
    box(head, 0.1, 0.035, 0.02, m, 0, 0.05, z, false);
  }
}

/* ── 그림 조각(스프라이트) ── */
const TEX = new Map<string, THREE.Texture>();
export function emojiTexture(ch: string): THREE.Texture {
  let t = TEX.get(ch);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.font = '48px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(ch, 32, 36);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.set(ch, t);
  return t;
}
/** 반짝이·하트·물방울 — 이모지 대신 직접 그린다(글꼴이 없어도 보이게) */
export function shapeTexture(kind: 'spark' | 'heart' | 'drop' | 'cloud' | 'smoke'): THREE.Texture {
  const key = `shape:${kind}`;
  let t = TEX.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  if (kind === 'spark') {
    x.fillStyle = '#ffe680';
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 9 : 30;
      x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    x.fill();
    x.fillStyle = '#fffbe0';
    x.beginPath(); x.arc(32, 32, 7, 0, Math.PI * 2); x.fill();
  } else if (kind === 'heart') {
    x.fillStyle = '#ff6b8a';
    x.beginPath();
    x.moveTo(32, 54);
    x.bezierCurveTo(4, 34, 10, 8, 32, 22);
    x.bezierCurveTo(54, 8, 60, 34, 32, 54);
    x.fill();
  } else if (kind === 'drop') {
    x.fillStyle = '#8fc4ff';
    x.beginPath();
    x.moveTo(32, 6);
    x.bezierCurveTo(48, 30, 50, 56, 32, 56);
    x.bezierCurveTo(14, 56, 16, 30, 32, 6);
    x.fill();
  } else {
    x.fillStyle = kind === 'cloud' ? '#6a7080' : 'rgba(240,240,240,0.9)';
    for (const [cx, cy, r] of [[22, 36, 14], [36, 30, 18], [48, 38, 12]]) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.set(key, t);
  return t;
}

/** 하늘 — 위아래 두 색, 밤에는 별 */
export function skyTexture(sky: Sky, season: Season): THREE.Texture {
  const [top, bottom] = skyColors(sky, season);
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const x = c.getContext('2d')!;
  const gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  x.fillStyle = gr;
  x.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ── 마을 ── */
const FIELD_EMOJI: Record<FieldKey, string> = {
  it: '💻', eng: '⚙️', sci: '🔬', med: '🩺', art: '🎨', music: '🎵', write: '✏️', food: '🍳', sport: '⚽', biz: '💼', edu: '📚',
};

export interface TownOpts { season: Season; open: Set<PlaceId>; props: FieldKey[]; trophies: number }

export interface Town {
  root: THREE.Group;
  /** 장소마다 누르는 자리(보이지 않는 상자)와 건물 묶음 */
  hits: THREE.Mesh[];
  buildings: Partial<Record<PlaceId, THREE.Group>>;
  /** 간판을 띄울 자리(건물 꼭대기 위) */
  signAt: Record<PlaceId, THREE.Vector3>;
  /** 장소 앞 — 사진 찍듯 다가갈 때의 기준 */
  front: Record<PlaceId, THREE.Vector3>;
  /** 건물 높이 */
  top: Record<PlaceId, number>;
  districtAt: { id: string; at: THREE.Vector3 }[];
  trees: THREE.Object3D[];
  animated: THREE.Object3D[];
  cars: Car[];
}

export function buildTown(layout: TownLayout, o: TownOpts): Town {
  const root = new THREE.Group();
  const r = rng(77);
  const season = o.season;

  /* 땅 — 지도 밖까지 넓게 깔아 가장자리가 비지 않게 */
  const far = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshLambertMaterial({ map: grassTexture(GRASS_FAR[season], 40) }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.02;
  far.receiveShadow = true;
  root.add(far);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W + 8, MAP_H + 8), new THREE.MeshLambertMaterial({ map: grassTexture(GRASS[season], 8) }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  /* 큰길과 거리 — 칸 줄을 이어 큰 판으로 */
  const asphalt = mat('#5d6270');
  const curb = mat('#c8c2b4');
  const lane = mat('#f4f0e0');
  const tiles = layout.tiles;
  const at = (x: number, y: number) => tiles[y * MAP_W + x];
  /* 세로 큰길(왼쪽) */
  let avX0 = MAP_W, avX1 = -1;
  for (let x = 0; x < MAP_W; x++) if (at(x, 0) === T.Avenue) { avX0 = Math.min(avX0, x); avX1 = Math.max(avX1, x); }
  if (avX1 >= 0) {
    box(root, avX1 - avX0 + 1, 0.05, MAP_H + 40, asphalt, toX(avX0) + (avX1 - avX0 + 1) / 2, 0, 0, false);
    box(root, 0.18, 0.09, MAP_H + 40, curb, toX(avX0) - 0.09, 0, 0, false);
    box(root, 0.18, 0.09, MAP_H + 40, curb, toX(avX1 + 1) + 0.09, 0, 0, false);
    for (let z = -MAP_H / 2 - 18; z < MAP_H / 2 + 18; z += 1.6) box(root, 0.08, 0.055, 0.7, lane, toX(avX0) + (avX1 - avX0 + 1) / 2, 0.005, z, false);
  }
  /* 가로 거리 — 같은 줄의 거리 칸을 한 판으로 */
  const rows: number[] = [];
  for (let y = 0; y < MAP_H; y++) if (at(MAP_W - 2, y) === T.Street) rows.push(y);
  for (let i = 0; i < rows.length; i++) {
    const y = rows[i];
    if (i > 0 && rows[i - 1] === y - 1) continue;
    const h = rows[i + 1] === y + 1 ? 2 : 1;
    const x0 = avX1 + 1;
    const w = MAP_W - x0 + 20;
    box(root, w, 0.05, h, asphalt, toX(x0) + w / 2, 0, toZ(y) + h / 2, false);
    box(root, w, 0.09, 0.16, curb, toX(x0) + w / 2, 0, toZ(y) - 0.08, false);
    box(root, w, 0.09, 0.16, curb, toX(x0) + w / 2, 0, toZ(y + h) + 0.08, false);
    for (let x = toX(x0) + 0.8; x < MAP_W / 2 + 20; x += 1.6) box(root, 0.7, 0.055, 0.08, lane, x, 0.005, toZ(y) + h / 2, false);
    /* 거리 남쪽 보도 */
    box(root, w, 0.07, 0.55, mat('#d6d0c4'), toX(x0) + w / 2, 0, toZ(y + h) + 0.44, false);
    /* 큰길과 만나는 곳의 건널목 */
    for (let k = 0; k < 5; k++) box(root, 0.5, 0.056, 0.16, lane, toX(x0) + 0.35, 0.005, toZ(y) + 0.2 + k * 0.4, false);
  }

  /* 마을 남쪽 강과 다리 */
  {
    const rz = MAP_H / 2 + 5.5;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(240, 5), new THREE.MeshLambertMaterial({ color: season === '겨울' ? '#cfe4f0' : '#4aa0d8' }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.01, rz);
    water.receiveShadow = true;
    root.add(water);
    for (const s2 of [-1, 1]) box(root, 240, 0.08, 0.8, mat(season === '겨울' ? '#eef2f4' : '#e6d6a8'), 0, 0, rz + s2 * 2.8, false);
    const ripple = mat(season === '겨울' ? '#e4f0f8' : '#7cc0ec');
    const rr = rng(9);
    for (let i = 0; i < 40; i++) box(root, 0.6 + rr() * 1.2, 0.02, 0.06, ripple, (rr() - 0.5) * 70, 0.01, rz + (rr() - 0.5) * 3.6, false);
    if (avX1 >= 0) {
      const mid = toX(avX0) + (avX1 - avX0 + 1) / 2;
      const w2 = avX1 - avX0 + 1;
      box(root, w2 + 0.6, 0.25, 6.4, mat('#b8b4ac'), mid, 0, rz, false);
      box(root, w2, 0.06, 6.4, asphalt, mid, 0.25, rz, false);
      for (const s2 of [-1, 1]) {
        box(root, 0.12, 0.32, 6.4, mat('#e0505a'), mid + s2 * (w2 / 2 + 0.2), 0.25, rz);
      }
    }
  }

  /* 장소 */
  const hits: THREE.Mesh[] = [];
  const buildings: Town['buildings'] = {};
  const signAt = {} as Town['signAt'];
  const front = {} as Town['front'];
  const top = {} as Town['top'];
  const animated: THREE.Object3D[] = [];
  for (const pl of PLACES) {
    const lot = layout.lots[pl.id];
    const cx = toX(lot.x + lot.w / 2);
    const fz = toZ(lot.y + lot.h) - 0.55;
    const g = new THREE.Group();
    g.userData.place = pl.id;
    /* 보도 */
    box(g, lot.w, 0.06, lot.h, mat('#ddd4c2'), cx, 0, toZ(lot.y + lot.h / 2), false);
    const spot = { cx, fz, lot, color: pl.color };
    /* 건물은 칸보다 조금 크게 — 앞면 가운데를 기준으로 키운다 */
    const b = new THREE.Group();
    if (o.open.has(pl.id)) BUILD[pl.id](b, spot, season, r); else construction(b, spot, pl.id, season, r);
    const big = pl.id === 'field' || pl.id === 'park' ? [1, 1, 1] : [1.1, 1.22, 1.1];
    b.scale.set(big[0], big[1], big[2]);
    b.position.set(cx * (1 - big[0]), 0, fz * (1 - big[2]));
    g.add(b);
    /* 뒤뜰 덤불 */
    if (pl.id !== 'park' && pl.id !== 'field') for (const dx of [-lot.w / 2 + 0.5, lot.w / 2 - 0.5]) ball(g, 0.34, mat(season === '겨울' ? '#dfe8ee' : shade(GRASS[season], 0.72)), cx + dx, 0.22, toZ(lot.y) + 0.5);
    root.add(g);
    buildings[pl.id] = g;
    const bb = new THREE.Box3().setFromObject(g);
    top[pl.id] = bb.max.y;
    signAt[pl.id] = new THREE.Vector3(cx, bb.max.y + 0.35, fz - 1.0);
    front[pl.id] = new THREE.Vector3(cx, 0, fz);
    g.traverse((c) => { if (c.userData.chimney || c.userData.fountain || c.userData.spin || c.userData.gear || c.userData.dish || c.userData.blink) animated.push(c); });
    /* 누르는 자리 — 땅의 칸 전체와 건물 높이 */
    const hit = new THREE.Mesh(UNIT_BOX, HIT);
    hit.scale.set(lot.w, Math.max(1, bb.max.y), lot.h + 1);
    hit.position.set(cx, Math.max(1, bb.max.y) / 2, toZ(lot.y + lot.h / 2) + 0.5);
    hit.userData.place = pl.id;
    root.add(hit);
    hits.push(hit);
    /* 가로등 — 장소 왼쪽 틈 */
    const lx = toX(lot.x) - 0.5;
    const lz = toZ(lot.y + lot.h) - 0.15;
    cyl(root, 0.05, 1.9, mat('#4a4e58'), lx, 0, lz, true);
    box(root, 0.36, 0.05, 0.06, mat('#4a4e58'), lx + 0.14, 1.86, lz, false);
    ball(root, 0.1, BULB, lx + 0.3, 1.8, lz);
  }

  /* 집 옆 꽃밭 — 관심 분야 소품과 트로피 */
  const flowerCols = ['#ff7a9a', '#ffd04a', '#ffffff', '#b88af0'];
  let fx0 = MAP_W, fx1 = -1, fy0 = MAP_H, fy1 = -1;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (at(x, y) !== T.Flower) continue;
    fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y);
    if (season === '겨울') continue;
    for (let k = 0; k < 2; k++) ball(root, 0.1, mat(flowerCols[Math.floor(r() * flowerCols.length)]), toX(x + 0.25 + r() * 0.5), 0.12, toZ(y + 0.25 + r() * 0.5));
  }
  if (fx1 >= 0) {
    const w = fx1 - fx0 + 1;
    const d = fy1 - fy0 + 1;
    box(root, w, 0.05, d, mat(season === '겨울' ? '#f2f6f8' : '#5a9a48'), toX(fx0) + w / 2, 0.005, toZ(fy0) + d / 2, false);
    /* 낮은 울타리 */
    for (let i = 0; i <= w * 2; i++) box(root, 0.07, 0.32, 0.07, mat('#f4ecd8'), toX(fx0) + i * 0.5, 0, toZ(fy1 + 1) - 0.1, false);
    const items: { emoji?: string; trophy?: boolean }[] = [
      ...o.props.slice(0, 6).map((f) => ({ emoji: FIELD_EMOJI[f] })),
      ...Array.from({ length: Math.min(o.trophies, 6) }, () => ({ trophy: true })),
    ];
    items.forEach((it, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = toX(fx0) + 0.75 + col * ((w - 1.5) / 3);
      const z = toZ(fy1 + 1) - 0.9 - row * 1.3;
      if (it.trophy) {
        const gold = mat('#f2c230');
        box(root, 0.36, 0.12, 0.36, mat('#8a6a3a'), x, 0, z);
        cyl(root, 0.06, 0.22, gold, x, 0.12, z);
        const cup = put(root, UNIT_CONE8, gold, 0.42, 0.36, 0.42, x, 0.52, z);
        cup.rotation.x = Math.PI;
        animated.push(cup);
        cup.userData.shine = true;
      } else {
        box(root, 0.42, 0.3, 0.42, mat('#f4ecd8'), x, 0, z);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(it.emoji!), transparent: true }));
        sp.scale.set(0.7, 0.7, 0.7);
        sp.position.set(x, 0.72, z);
        sp.userData.bob = i;
        animated.push(sp);
        root.add(sp);
      }
    });
  }

  /* 나무 — 지도에 찍힌 자리 + 지도 밖 둘레 */
  const trees: THREE.Object3D[] = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (at(x, y) === T.Tree) trees.push(tree(root, toX(x + 0.5), toZ(y + 0.5), season, r, 1.15));
  }
  for (let i = 0; i < 70; i++) {
    const side = i % 4;
    const a = r();
    const d = 1.2 + r() * 7;
    let x = 0, z = 0;
    if (side === 0) { x = -MAP_W / 2 + (a * MAP_W); z = -MAP_H / 2 - d; }
    else if (side === 1) { x = MAP_W / 2 + d; z = -MAP_H / 2 + a * (MAP_H + 6); }
    else if (side === 2) { x = -MAP_W / 2 - d - 0.5; z = -MAP_H / 2 + a * (MAP_H + 6); }
    else { x = -MAP_W / 2 + a * MAP_W; z = MAP_H / 2 + d + 0.5; }
    if (Math.abs(x - toX(avX0 + 1)) < 1.6) continue;
    trees.push(tree(root, x, z, season, r, 1.3));
  }
  /* 구역 이름표 자리 — 지도 왼쪽 끝 */
  const districtAt = layout.districtSigns.map((d) => ({ id: d.id, at: new THREE.Vector3(toX(avX0) + (avX1 - avX0 + 1) / 2, 0.3, toZ(d.y + 2.5)) }));
  /* 구역 이름 앞 작은 표지석(구역 색) */
  for (const d of layout.districtSigns) {
    const dist = DISTRICTS.find((x) => x.id === d.id)!;
    box(root, 1.0, 0.5, 0.5, mat(dist.color), toX(d.x + 1.5), 0, toZ(d.y + 4));
  }

  /* 자동차 — 거리마다 오가고, 큰길에는 버스도 */
  const cars: Car[] = [];
  const streetTops = rows.filter((y, i) => i === 0 || rows[i - 1] !== y - 1);
  streetTops.forEach((y, i) => {
    for (const dir of [1, -1] as const) {
      const obj = makeCar(CAR_COLORS[(i * 2 + (dir > 0 ? 0 : 1)) % CAR_COLORS.length]);
      root.add(obj);
      cars.push({ obj, axis: 'x', lane: toZ(y) + (dir > 0 ? 1.5 : 0.5), dir, min: toX(avX1 + 1) - 1, max: MAP_W / 2 + 6, speed: 2.2 + r() * 1.2, at: r() });
    }
  });
  if (avX1 >= 0) {
    const mid = toX(avX0) + (avX1 - avX0 + 1) / 2;
    cars.push({ obj: makeCar('#3cb06a', true), axis: 'z', lane: mid - 0.5, dir: 1, min: -MAP_H / 2 - 8, max: MAP_H / 2 + 8, speed: 2.4, at: 0.2 });
    cars.push({ obj: makeCar(CAR_COLORS[1]), axis: 'z', lane: mid + 0.5, dir: -1, min: -MAP_H / 2 - 8, max: MAP_H / 2 + 8, speed: 3.2, at: 0.6 });
    cars.push({ obj: makeCar(CAR_COLORS[2]), axis: 'z', lane: mid - 0.5, dir: 1, min: -MAP_H / 2 - 8, max: MAP_H / 2 + 8, speed: 3.0, at: 0.75 });
    for (const c of cars.slice(-3)) root.add(c.obj);
  }
  return { root, hits, buildings, signAt, front, top, districtAt, trees, animated, cars };
}

/** 그룹 안의 도형·재료를 돌려준다 — 공유하는 재료·기본 도형은 남긴다 */
export function disposeTown(g: THREE.Object3D) {
  const keep = new Set<THREE.BufferGeometry>([UNIT_BOX, UNIT_PRISM, UNIT_CYL, UNIT_CYL6, UNIT_CONE4, UNIT_CONE8, UNIT_SPHERE, UNIT_BALL]);
  g.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !keep.has(m.geometry)) m.geometry.dispose();
    if ((c as THREE.Sprite).isSprite) (c as THREE.Sprite).material.dispose();
  });
}
