import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { markFlat, markShared } from './bake';
import { surfId, windowTexture, type Surf } from './surface';

/** 마을을 짓는 재료와 기본 도형 */

/* ── 재료 ── */
const MATS = new Map<string, THREE.MeshLambertMaterial>();
/** 단색 재료 — surf 를 주면 그 표면 무늬가 입혀진다 */
export function mat(color: string, surf: Surf = 'none', gloss = false): THREE.MeshLambertMaterial {
  const key = `${color}|${surf}|${gloss}`;
  let m = MATS.get(key);
  if (!m) {
    m = markFlat(new THREE.MeshLambertMaterial({ color }));
    /* 장난감 같은 원색은 채도를 눌러 페인트·천에 있을 법한 색으로 */
    const hsl = { h: 0, s: 0, l: 0 };
    m.color.getHSL(hsl, THREE.SRGBColorSpace);
    if (hsl.s > 0.5) m.color.setHSL(hsl.h, 0.5 + (hsl.s - 0.5) * 0.4, hsl.l * (hsl.l > 0.4 && hsl.l < 0.75 ? 0.92 : 1), THREE.SRGBColorSpace);
    m.userData.surf = surfId(surf);
    m.userData.gloss = gloss;
    MATS.set(key, m);
  }
  return m;
}
/** 창문 — 밤에는 불이 켜진다 */
export const WINDOW = markShared(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffb45a', emissiveIntensity: 0, roughness: 0.12, metalness: 0.1 }));
/** 자동차·상점의 어두운 유리 */
export const GLASS = markShared(new THREE.MeshStandardMaterial({ color: '#2c3a44', roughness: 0.06, metalness: 0.35 }));
/** 물 */
export const WATER = markShared(new THREE.MeshStandardMaterial({ color: '#3f7f98', roughness: 0.1, metalness: 0.2 }));
/** 가로등 전구 */
export const BULB = markShared(new THREE.MeshLambertMaterial({ color: '#fff4d0', emissive: '#ffd27a', emissiveIntensity: 0.2 }));
/** 큰 화면(미디어센터) */
export const SCREEN = markShared(new THREE.MeshLambertMaterial({ color: '#1a2a4a', emissive: '#5ac8ff', emissiveIntensity: 0.6 }));

/** 그림이 필요한 재료를 채운다 — 브라우저에서만 부른다 */
export function prepareMaterials() {
  if (WINDOW.map) return;
  WINDOW.map = WINDOW.emissiveMap = windowTexture();
  WINDOW.needsUpdate = true;
}

/* ── 도형 ── */
/** 여러 곳에서 함께 쓰는 도형 — 치울 때 남긴다 */
export const keep = <G extends THREE.BufferGeometry>(g: G): G => { g.userData.keep = true; return g; };
/** 면마다 평평하게 */
const crisp = (g: THREE.BufferGeometry) => { const f = g.toNonIndexed(); f.computeVertexNormals(); return keep(f); };

export const UNIT_BOX = keep(new THREE.BoxGeometry(1, 1, 1));
/** 맞배지붕 — 폭 1(x), 높이 1, 깊이 1(z), 용마루가 x 방향 */
export const UNIT_PRISM = (() => {
  const A = [-0.5, 0, -0.5], B = [-0.5, 0, 0.5], C = [-0.5, 1, 0];
  const A2 = [0.5, 0, -0.5], B2 = [0.5, 0, 0.5], C2 = [0.5, 1, 0];
  const tris = [A, B, C, A2, C2, B2, B, B2, C2, B, C2, C, A, C, C2, A, C2, A2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return keep(g);
})();
export const UNIT_CYL = keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 18));
export const UNIT_ROD = keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 7));
export const UNIT_CONE4 = crisp(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4));
export const UNIT_CONE = keep(new THREE.ConeGeometry(0.5, 1, 14));
/** 공 — 작은 것은 성기게, 큰 것은 곱게 */
/** 20면체를 둥글게 빛나게 — 잎에 가려지는 속과 아주 작은 알갱이 */
export const UNIT_CORE = (() => { const g = new THREE.IcosahedronGeometry(0.5, 0); g.setAttribute('normal', g.getAttribute('position').clone()); g.normalizeNormals(); return keep(g); })();
const SPHERES = [1, 2, 3].map((d) => keep(new THREE.IcosahedronGeometry(0.5, d)));
export const UNIT_BEAD = SPHERES[0];
/** 우산·파라솔 */
export const UNIT_DOME = keep(new THREE.SphereGeometry(0.62, 20, 6, 0, Math.PI * 2, 0, 0.94).translate(0, -0.366, 0).scale(1, 3.93, 1));
/** 땅에 눕힌 네모 */
export const UNIT_FLOOR = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

export function put(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, shadow = true) {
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

const ROUNDED = new Map<string, THREE.BufferGeometry>();
/** 모서리를 둥글린 상자 — r 을 주지 않으면 얇은 쪽에 맞춘다 */
export function rbox(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true, r = Math.min(0.035, Math.min(w, h, d) * 0.3)) {
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join('|');
  let geo = ROUNDED.get(key);
  if (!geo) ROUNDED.set(key, geo = keep(new RoundedBoxGeometry(w, h, d, r > 0.03 ? 2 : 1, r)));
  return put(g, geo, m, 1, 1, 1, x, y + h / 2, z, shadow);
}
export const prism = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, alongZ = false) => {
  const mesh = put(g, UNIT_PRISM, m, alongZ ? d : w, h, alongZ ? w : d, x, y, z);
  if (alongZ) mesh.rotation.y = Math.PI / 2;
  return mesh;
};
export const cyl = (g: THREE.Object3D, r: number, h: number, m: THREE.Material, x: number, y: number, z: number, thin = false) =>
  put(g, thin ? UNIT_ROD : UNIT_CYL, m, r * 2, h, r * 2, x, y + h / 2, z);
export const ball = (g: THREE.Object3D, r: number, m: THREE.Material, x: number, y: number, z: number, fine = false) =>
  put(g, fine || r > 0.28 ? SPHERES[2] : r > 0.09 ? SPHERES[1] : r > 0.03 ? SPHERES[0] : UNIT_CORE, m, r * 2, r * 2, r * 2, x, y, z);
/** 고깔 — y 는 가운데 높이 */
export const cone = (g: THREE.Object3D, r: number, h: number, m: THREE.Material, x: number, y: number, z: number) =>
  put(g, UNIT_CONE, m, r * 2, h, r * 2, x, y, z);
/** 두 점을 잇는 둥근 막대 — 굵기를 양끝에 따로 준다 */
export function limb(g: THREE.Object3D, m: THREE.Material, from: [number, number, number], to: [number, number, number], r0: number, r1: number) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const len = a.distanceTo(b);
  const key = `limb|${len.toFixed(3)}|${r0}|${r1}`;
  let geo = ROUNDED.get(key);
  if (!geo) {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 3; i++) { const t = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.sin(t) * r1, -len / 2 - Math.cos(t) * r1)); }
    for (let i = 0; i <= 3; i++) { const t = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.cos(t) * r0, len / 2 + Math.sin(t) * r0)); }
    ROUNDED.set(key, geo = keep(new THREE.LatheGeometry(pts, 10)));
  }
  const mesh = put(g, geo, m, 1, 1, 1, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.sub(b).normalize());
  return mesh;
}

/* ── 색 ── */
export const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return `#${c.getHexString()}`;
};
/** 흰색을 섞어 부드럽게 */
export const soft = (hex: string, k: number) => `#${new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k).getHexString()}`;
/** 장난감 같은 원색을 페인트·기와에 있을 법한 색으로 */
export const natural = (hex: string, k = 0.6) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s * k, hsl.l * 0.86);
  return `#${c.getHexString()}`;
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
