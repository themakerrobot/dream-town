import * as THREE from 'three';
import type { Season } from '../world';
import { bake, markShared } from './bake';
import { UNIT_CORE, ball, cone, keep, mat, put, rng, shade } from './kit';

/**
 * 나무와 풀 — 잎 뭉치 그림을 붙인 작은 판 수십 장을 겹쳐 무성한 잎을 만든다.
 * 판의 법선을 나무 바깥쪽으로 맞춰 한 덩어리처럼 부드럽게 빛을 받는다.
 */

/** 잎 재료 — 그림 한 장(넓은 잎·솔잎·풀포기)을 함께 쓰고 색은 꼭짓점에서 온다 */
export const LEAF = markShared(new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }));
LEAF.onBeforeCompile = (sh) => {
  /* 뒷면도 앞면과 같은 쪽으로 빛을 받게 — 판이 아니라 잎 덩어리로 보인다 */
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
};
LEAF.customProgramCacheKey = () => 'leaf';

const CELL = 256;
type Kind = 'leaf' | 'needle' | 'tuft';
const COL: Record<Kind, number> = { leaf: 0, needle: 1, tuft: 2 };

export function prepareFoliage() {
  if (LEAF.map) return;
  const W = CELL * 4;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = CELL;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const r = rng(12);
  const tone = (k: number) => { const v = Math.round(255 * k); return `rgb(${v},${v},${Math.round(v * 0.94)})`; };
  /* 넓은 잎 — 바깥으로 뻗은 잎을 어두운 것부터 겹친다 */
  for (let i = 0; i < 110; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 92;
    x.save();
    x.translate(CELL / 2 + Math.cos(a) * d, CELL / 2 + Math.sin(a) * d);
    x.rotate(a + (r() - 0.5) * 1.5);
    const len = 15 + r() * 12, wide = len * 0.44, k = 0.55 + (i / 110) * 0.35 + r() * 0.1;
    x.fillStyle = tone(k);
    x.beginPath(); x.moveTo(-len, 0); x.quadraticCurveTo(0, -wide * 1.7, len, 0); x.quadraticCurveTo(0, wide * 1.7, -len, 0); x.fill();
    x.strokeStyle = tone(k * 0.82);
    x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(-len, 0); x.lineTo(len * 0.8, 0); x.stroke();
    x.restore();
  }
  /* 솔가지 — 왼쪽 가운데에서 오른쪽으로 뻗은 가지에 바늘잎 */
  x.save();
  x.translate(CELL, CELL / 2);
  for (const [oy, len, up] of [[0, 240, 0], [0, 175, -0.42], [0, 175, 0.42], [0, 120, -0.8], [0, 120, 0.8]]) {
    x.save();
    x.translate(6, oy);
    x.rotate(up);
    for (let s = 0; s < len; s += 3) for (const q of [-1, 1]) {
      const n = (30 - (s / len) * 14) * (0.8 + r() * 0.4);
      x.strokeStyle = tone(0.55 + r() * 0.42);
      x.lineWidth = 3.4;
      x.beginPath(); x.moveTo(s, 0); x.lineTo(s + n * 0.75, q * n * 0.75); x.stroke();
    }
    x.restore();
  }
  x.restore();
  /* 풀포기 */
  for (let i = 0; i < 46; i++) {
    const bx = CELL * 2 + 70 + r() * 116, lean = (r() - 0.5) * 120, h = 110 + r() * 135;
    x.fillStyle = tone(0.6 + r() * 0.4);
    x.beginPath(); x.moveTo(bx - 6, CELL); x.quadraticCurveTo(bx + lean * 0.2, CELL - h * 0.6, bx + lean, CELL - h); x.quadraticCurveTo(bx + lean * 0.3 + 6, CELL - h * 0.5, bx + 6, CELL); x.fill();
  }
  /* 비어 있는 곳도 잎색으로 채워 가장자리에 검은 테가 생기지 않게 한다 */
  const img = x.getImageData(0, 0, W, CELL);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 200) { d[i] = d[i + 1] = 178; d[i + 2] = 168; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, CELL);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  LEAF.map = t;
  LEAF.needsUpdate = true;
}

/** 잎 판을 모으는 그릇 */
class Cards {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = [];
  /** 가운데 c, 가로 u, 세로 v 인 판 — 법선은 n, 색은 tint */
  add(kind: Kind, c: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3, tint: THREE.Color) {
    const u0 = (COL[kind] + 0.01) / 4, u1 = (COL[kind] + 0.99) / 4;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b, c.z + u.z * a + v.z * b);
      this.nor.push(n.x, n.y, n.z);
      /* 그림은 위에서 아래로 저장되어 있다 */
      this.uv.push(a < 0 ? u0 : u1, b < 0 ? 0.99 : 0.01);
      this.col.push(tint.r, tint.g, tint.b);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return keep(g);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const CACHE = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => { let g = CACHE.get(key); if (!g) CACHE.set(key, g = make()); return g; };

/** 둥근 잎 덩어리들 — lumps 는 [x, y, z, 반지름] */
function crown(color: string, lumps: number[][], per: number, size: number, seed: number) {
  const cards = new Cards();
  const r = rng(seed);
  const base = new THREE.Color(color), tint = new THREE.Color();
  const mid = new THREE.Vector3();
  let low = Infinity, high = -Infinity;
  for (const [x, y, z, q] of lumps) { mid.add(new THREE.Vector3(x, y, z)); low = Math.min(low, y - q); high = Math.max(high, y + q); }
  mid.divideScalar(lumps.length);
  for (const [x, y, z, q] of lumps) {
    const n = Math.round(per * (q / 0.4) ** 2);
    for (let i = 0; i < n; i++) {
      /* 공 겉면에 고르게(황금각) */
      const h = 1 - ((i + 0.5) / n) * 1.75, a = i * 2.39996 + seed;
      const out = new THREE.Vector3(Math.cos(a) * Math.sqrt(Math.max(0, 1 - h * h)), h, Math.sin(a) * Math.sqrt(Math.max(0, 1 - h * h)));
      const c = new THREE.Vector3(x, y, z).addScaledVector(out, q * (0.78 + r() * 0.2));
      /* 판은 바깥을 보되 제각각 기운다 */
      const face = out.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.2, r() - 0.5).multiplyScalar(1.1)).normalize();
      const u = new THREE.Vector3().crossVectors(Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP, face).normalize();
      const v = new THREE.Vector3().crossVectors(face, u);
      const turn = r() * Math.PI * 2, s = size * (0.8 + r() * 0.45);
      const uu = u.clone().multiplyScalar(Math.cos(turn) * s).addScaledVector(v, Math.sin(turn) * s);
      const vv = v.clone().multiplyScalar(Math.cos(turn) * s).addScaledVector(u, -Math.sin(turn) * s);
      const nor = c.clone().sub(mid).normalize().add(out).addScaledVector(UP, 0.25).normalize();
      const lit = 0.62 + 0.5 * ((c.y - low) / (high - low));
      tint.copy(base).offsetHSL((r() - 0.5) * 0.035, 0, 0).multiplyScalar(lit * (0.9 + r() * 0.2) * 1.18);
      cards.add('leaf', c, uu, vv, nor, tint);
    }
  }
  return cards.build();
}

/** 침엽수 — 층층이 처진 가지 */
function firs(color: string) {
  const cards = new Cards();
  const r = rng(8);
  const base = new THREE.Color(color), tint = new THREE.Color();
  const tiers = 9;
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1);
    const len = 0.62 * (1 - f) + 0.1, y = 0.5 + f * 1.24, n = Math.round(9 - f * 4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.7 + r() * 0.3, l = len * (0.88 + r() * 0.24);
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const dir = out.clone().multiplyScalar(Math.cos(0.42)).addScaledVector(UP, -Math.sin(0.42));
      const side = new THREE.Vector3().crossVectors(UP, out);
      const c = new THREE.Vector3(0, y, 0).addScaledVector(dir, l / 2);
      tint.copy(base).multiplyScalar((0.75 + f * 0.4) * (0.9 + r() * 0.25) * 1.2);
      cards.add('needle', c, dir.clone().multiplyScalar(l / 2), side.multiplyScalar(l * 0.52), out.clone().multiplyScalar(0.75).add(UP).normalize(), tint);
    }
  }
  return cards.build();
}

const LUMPS = [[0, 1.02, 0, 0.42], [0.27, 1.26, 0.06, 0.32], [-0.27, 1.16, 0.12, 0.31], [0.02, 1.45, -0.08, 0.29], [0.06, 1.05, -0.27, 0.3], [0.1, 0.98, 0.3, 0.27]];

/** 덤불·화분의 풀잎 덩어리 */
export function bush(g: THREE.Object3D, r: number, color: string, x: number, y: number, z: number) {
  put(g, UNIT_CORE, mat(shade(color, 0.55)), r * 1.55, r * 1.45, r * 1.55, x, y, z, false);
  put(g, cached(`bush|${color}`, () => crown(color, [[0, 0, 0, 1]], 5, 0.5, 4)), LEAF, r, r * 0.9, r, x, y, z);
}
/** 풀포기 — 엇갈린 판 두 장 */
export function tuft(g: THREE.Object3D, h: number, color: string, x: number, z: number, turn: number) {
  const geo = cached(`tuft|${color}`, () => {
    const cards = new Cards();
    const base = new THREE.Color(color).multiplyScalar(1.3);
    for (const a of [0, Math.PI / 2]) cards.add('tuft', new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6), new THREE.Vector3(0, 0.5, 0), UP, base);
    return cards.build();
  });
  put(g, geo, LEAF, h, h, h, x, 0, z, false).rotation.y = turn;
}

/* ── 계절과 나무 ── */
export const GRASS: Record<Season, string> = { 봄: '#86a85c', 여름: '#6d8a50', 가을: '#a89a5c', 겨울: '#e4eaee' };
const LEAVES: Record<Season, string[]> = {
  봄: ['#efb6c8', '#f3cbd8', '#7fa650'],
  여름: ['#557a3e', '#648545', '#4a6c3a'],
  가을: ['#b87a42', '#a55f42', '#c2a05a'],
  겨울: ['#b9c6cc', '#c6d0d4', '#6f8478'],
};

/** 나무 한 그루의 자리와 생김새 */
export interface TreeSpot { x: number; z: number; s: number; turn: number; sway: number; kind: string }

export function treeSpot(x: number, z: number, season: Season, r: () => number, size: number): TreeSpot {
  const s = size * (0.85 + r() * 0.4);
  const pine = season === '겨울' ? r() < 0.5 : r() < 0.18;
  const leaves = LEAVES[season];
  return { x, z, s, turn: r() * Math.PI, sway: r() * 6, kind: pine ? 'pine' : leaves[Math.floor(r() * leaves.length)] };
}

/** 줄기·가지 — 위에서 아래로, 뚜껑 없는 여섯 모 기둥 */
function branch(g: THREE.Object3D, m: THREE.Material, top: number[], bottom: number[], r0: number, r1: number) {
  const a = new THREE.Vector3(...top), b = new THREE.Vector3(...bottom);
  const mesh = put(g, new THREE.CylinderGeometry(r0, r1, a.distanceTo(b), 6, 1, true), m, 1, 1, 1, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  mesh.quaternion.setFromUnitVectors(UP, a.sub(b).normalize());
}

/** 크기 1짜리 나무 모형 — kind 는 'pine' 이거나 잎 색 */
export function treeModel(kind: string, season: Season): THREE.Group {
  const t = new THREE.Group();
  const bark = mat(kind === 'pine' ? '#5e4636' : '#6e5440', 'wood');
  if (kind === 'pine') {
    branch(t, bark, [0, 1.7, 0], [0, 0, 0], 0.02, 0.075);
    cone(t, 0.34, 1.3, mat(season === '겨울' ? '#33483e' : '#243c2a'), 0, 1.12, 0);
    put(t, cached(`pine|${season}`, () => firs(season === '겨울' ? '#5d7a6c' : '#3d6644')), LEAF, 1, 1, 1, 0, 0, 0);
    return t;
  }
  /* 밑동이 굵고 위에서 갈라지는 줄기 */
  branch(t, bark, [0.01, 0.75, 0], [0, 0, 0], 0.055, 0.085);
  branch(t, bark, [0.22, 1.12, 0.04], [0.01, 0.62, 0], 0.022, 0.045);
  branch(t, bark, [-0.22, 1.05, 0.1], [0, 0.6, 0], 0.022, 0.045);
  for (const [x, y, z, q] of LUMPS) put(t, UNIT_CORE, mat(shade(kind, 0.5)), q * 1.3, q * 1.3, q * 1.3, x, y, z, false);
  put(t, cached(`tree|${kind}`, () => crown(kind, LUMPS, 24, 0.165, 21)), LEAF, 1, 1, 1, 0, 0, 0);
  if (season === '여름') for (const [x, y, z] of [[0.3, 1.0, 0.42], [-0.2, 0.95, 0.42], [0.1, 1.3, 0.38], [0.5, 1.2, 0.2]]) ball(t, 0.035, mat('#b8402f'), x, y, z);
  return t;
}

/** 나무숲 — 같은 생김새끼리 한 번에 그린다. 흔들림과 숨기기는 한 그루씩 */
export class Forest {
  readonly root = new THREE.Group();
  private readonly packs: { meshes: THREE.InstancedMesh[]; spots: TreeSpot[] }[] = [];
  private readonly o = new THREE.Object3D();
  constructor(spots: TreeSpot[], season: Season) {
    for (const kind of new Set(spots.map((t) => t.kind))) {
      const mine = spots.filter((t) => t.kind === kind);
      const model = bake(treeModel(kind, season), { ground: true, snow: season === '겨울' });
      const meshes = (model.children as THREE.Mesh[]).map((part) => {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, mine.length);
        mesh.castShadow = part.castShadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.root.add(mesh);
        return mesh;
      });
      this.packs.push({ meshes, spots: mine });
    }
    this.update(0, () => false);
  }
  update(t: number, hide: (s: TreeSpot) => boolean) {
    const o = this.o;
    for (const { meshes, spots } of this.packs) {
      spots.forEach((s, i) => {
        o.position.set(s.x, 0, s.z);
        o.rotation.set(0, s.turn, Math.sin(t * 1.3 + s.sway) * 0.02);
        o.scale.setScalar(hide(s) ? 0 : s.s);
        o.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, o.matrix);
      });
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    }
  }
}

export function tree(g: THREE.Object3D, x: number, z: number, season: Season, r: () => number, size = 1) {
  const s = treeSpot(x, z, season, r, size);
  const t = treeModel(s.kind, season);
  t.position.set(x, 0, z);
  t.scale.setScalar(s.s);
  t.rotation.y = s.turn;
  g.add(t);
}
