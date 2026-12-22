import * as THREE from 'three';
import { DISTRICTS, PLACES } from '../data';
import { skyColors, type Sky } from '../render';
import { MAP_H, MAP_W, T, type Lot, type TownLayout } from '../towntop';
import type { FieldKey, PlaceId } from '../types';
import type { Season } from '../world';
import { bake, markLive, markShared } from './bake';
import { CAR_COLORS, type Car, headlight, makeCar } from './car';
import { Forest, GRASS, type TreeSpot, bush, tree, treeSpot, tuft } from './foliage';
import {
  BULB, GLASS, SCREEN, UNIT_BOX, UNIT_CONE, UNIT_CONE4, UNIT_CORE, UNIT_FLOOR, WATER, WINDOW,
  ball, box, cone, cyl, mat, natural, prism, put, rbox, rng, shade, soft,
} from './kit';
import { glowTexture } from './light';
import { grassTexture } from './surface';

/**
 * 3D 꿈마을 — 위에서 내려다본 지도(towntop)의 칸 배치를 그대로 세운다.
 * 모델 파일 없이 코드로 만든 모양에 표면 무늬를 입힌다. 1칸 = 1단위, 칸 (x, y) → 땅 (X, Z).
 */

export const toX = (x: number) => x - MAP_W / 2;
export const toZ = (y: number) => y - MAP_H / 2;
/** 칸 가운데 */
export const tileCenter = (t: { x: number; y: number }) => new THREE.Vector3(toX(t.x + 0.5), 0, toZ(t.y + 0.5));

/** 가로등·창문·전조등이 땅에 만드는 불빛 웅덩이 — 어두울 때만 보인다 */
export const POOL = new THREE.MeshBasicMaterial({ color: '#ffc873', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, visible: false });
/** 전구 둘레의 번짐 */
export const HALO = new THREE.PointsMaterial({ color: '#ffd48a', size: 1.5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, visible: false });
const HIT = new THREE.MeshBasicMaterial({ visible: false });

/** 정면 창문 줄 — 건물 앞면(z = fz) 위에 */
function windows(g: THREE.Object3D, cx: number, fz: number, width: number, cols: number, rows: number, y0: number, floorH: number, skip?: (c: number, r: number) => boolean) {
  const step = width / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (skip?.(c, r)) continue;
      const x = cx - width / 2 + step * (c + 0.5);
      const w = step * 0.55, h = floorH * 0.45, y = y0 + r * floorH + floorH * 0.3;
      box(g, w + 0.12, h + 0.12, 0.05, mat('#f1ede4'), x, y - 0.06, fz + 0.005, false);
      box(g, w, h, 0.06, WINDOW, x, y, fz + 0.02, false);
      box(g, 0.035, h, 0.07, mat('#f1ede4'), x, y, fz + 0.025, false);
      box(g, w + 0.2, 0.06, 0.14, mat('#d8d0c0'), x, y - 0.1, fz + 0.05, false);
    }
  }
}
/** 옆벽 창문 — 양쪽 벽(폭 w, 깊이 d, 앞면 z = fz)에 두 칸씩 */
function sideWindows(g: THREE.Object3D, cx: number, fz: number, w: number, d: number, rows: number, y0: number, floorH: number) {
  const h = floorH * 0.45;
  /* 건물 아래를 두르는 돌 굽도리와 모서리 물받이 */
  const foot = mat('#a39c90', 'stone');
  for (const s of [-1, 1]) {
    box(g, 0.06, 0.2, d + 0.1, foot, cx + s * (w / 2 + 0.02), 0, fz - d / 2, false);
    cyl(g, 0.035, y0 + rows * floorH, mat('#8d8f92'), cx + s * (w / 2 - 0.12), 0, fz + 0.04, true);
  }
  box(g, w + 0.1, 0.2, 0.06, foot, cx, 0, fz + 0.015, false);
  for (const s of [-1, 1]) for (let r = 0; r < rows; r++) for (const k of [0.3, 0.7]) {
    const x = cx + s * (w / 2), y = y0 + r * floorH + floorH * 0.3, z = fz - d * k;
    box(g, 0.05, h + 0.12, 0.62, mat('#f1ede4'), x + s * 0.005, y - 0.06, z, false);
    box(g, 0.06, h, 0.5, WINDOW, x + s * 0.02, y, z, false);
    box(g, 0.07, h, 0.035, mat('#f1ede4'), x + s * 0.025, y, z, false);
    box(g, 0.14, 0.06, 0.7, mat('#d8d0c0'), x + s * 0.05, y - 0.1, z, false);
  }
}
const door = (g: THREE.Object3D, cx: number, fz: number, w = 0.7, h = 1.05, color = '#6a4428') => {
  box(g, w + 0.14, h + 0.08, 0.06, mat('#3a2a20'), cx, 0, fz + 0.01, false);
  box(g, w, h, 0.08, mat(natural(color, 0.8), 'wood'), cx, 0, fz + 0.03, false);
  rbox(g, w * 0.62, h * 0.34, 0.1, WINDOW, cx, h * 0.54, fz + 0.03, false);
  for (const k of [0.1, 0.32]) rbox(g, w * 0.62, h * 0.16, 0.1, mat(shade(natural(color, 0.8), 0.86), 'wood'), cx, h * k, fz + 0.03, false);
  ball(g, 0.035, mat('#c9a860', 'none', true), cx + w * 0.4, h * 0.48, fz + 0.1);
  box(g, w + 0.36, 0.07, 0.3, mat('#b8b1a4', 'stone'), cx, 0, fz + 0.14, false);
};
/** 처마 밑 간판 띠(장소 색) */
const band = (g: THREE.Object3D, cx: number, fz: number, w: number, y: number, color: string) => box(g, w, 0.34, 0.12, mat(natural(color, 0.9)), cx, y, fz + 0.06);

/* ── 지붕 — 위에서 내려다보는 화면이라 가장 넓게 보이는 면이다 ── */
/** 맞배지붕 — 기와 줄과 용마루 */
function gable(g: THREE.Object3D, w: number, h: number, d: number, color: string, x: number, y: number, z: number) {
  prism(g, w, h, d, mat(color, 'tile'), x, y, z);
  /* 박공 벽 — 기와 끝보다 안쪽 */
  for (const s of [-1, 1]) {
    prism(g, 0.04, h - 0.12, d - 0.4, mat('#d9cfbd', 'siding'), x + s * (w / 2 + 0.005), y, z);
    /* 처마 홈통 */
    const gutter = cyl(g, 0.055, w + 0.04, mat('#80838a'), x, 0, z + s * (d / 2 + 0.02), true);
    gutter.rotation.z = Math.PI / 2;
    gutter.position.y = y + 0.02;
    const slope = Math.hypot(d / 2, h) + 0.06;
    for (const q of [-1, 1]) {
      const fascia = box(g, 0.08, 0.1, slope, mat('#ece6da'), x + s * (w / 2 + 0.03), 0, z + q * (d / 4), false);
      fascia.position.y = y + h / 2 + 0.01;
      fascia.rotation.x = q * Math.atan2(h, d / 2);
    }
  }
  const ridge = cyl(g, 0.09, w + 0.1, mat(shade(color, 0.8), 'tile'), x, 0, z);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.y = y + h;
}

type RoofItem = ['ac' | 'vent' | 'solar' | 'plant' | 'hatch', number, number];
/** 옥상 — 난간과 실외기·태양광판·화분 같은 살림 */
function flatRoof(g: THREE.Object3D, w: number, d: number, color: string, x: number, y: number, z: number, items: RoofItem[] = []) {
  const rail = mat('#cbc5b9', 'stone');
  box(g, w - 0.1, 0.16, d - 0.1, mat(soft(color, 0.12), 'plaster'), x, y, z); // 난간과 면이 겹치지 않게 조금 작게
  for (const s of [-1, 1]) {
    box(g, w, 0.32, 0.14, rail, x, y, z + s * (d / 2 - 0.07));
    box(g, 0.14, 0.32, d, rail, x + s * (w / 2 - 0.07), y, z);
  }
  const top = y + 0.16;
  for (const [kind, dx, dz] of items) {
    const ix = x + dx, iz = z + dz;
    if (kind === 'ac') {
      rbox(g, 0.6, 0.34, 0.42, mat('#d5d7d8'), ix, top, iz);
      cyl(g, 0.15, 0.03, mat('#565c64'), ix, top + 0.33, iz);
    } else if (kind === 'vent') {
      cyl(g, 0.09, 0.3, mat('#b4bac2'), ix, top, iz, true);
      cyl(g, 0.15, 0.08, mat('#8c949e'), ix, top + 0.3, iz, true);
    } else if (kind === 'solar') {
      for (const s of [-0.36, 0.36]) {
        const p = box(g, 0.64, 0.05, 0.7, mat('#1d2c4a', 'none', true), ix + s, top + 0.16, iz);
        p.rotation.x = 0.42;
        for (const k of [-0.16, 0.16]) { const l = box(g, 0.03, 0.055, 0.7, mat('#7f9ccc'), ix + s + k, top + 0.162, iz, false); l.rotation.x = 0.42; }
      }
    } else if (kind === 'plant') {
      box(g, 0.9, 0.18, 0.34, mat('#8a6a4e', 'wood'), ix, top, iz);
      for (const k of [-0.28, 0, 0.28]) bush(g, 0.2, k ? '#5d8a44' : '#7b9e52', ix + k, top + 0.26, iz);
    } else {
      box(g, 0.7, 0.42, 0.7, mat('#cfc8bc', 'plaster'), ix, top, iz);
      box(g, 0.8, 0.06, 0.8, mat(shade(color, 0.7)), ix, top + 0.42, iz);
    }
  }
}

/** 공원 한쪽의 계절 코너 — 소풍 돗자리·수박·호박·눈사람과 장식 나무 */
function corner(g: THREE.Object3D, season: Season, x: number, z: number) {
  if (season === '봄') {
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) box(g, 0.25, 0.03, 0.25, mat((i + k) % 2 ? '#ffffff' : '#ff8aa0'), x - 0.1 + i * 0.25, 0.08, z - 0.2 + k * 0.25, false);
    box(g, 0.3, 0.18, 0.2, mat('#c89058'), x + 0.5, 0.11, z - 0.1);
    box(g, 0.32, 0.04, 0.22, mat('#a06a3a'), x + 0.5, 0.29, z - 0.1);
    ball(g, 0.07, mat('#e04040'), x + 0.1, 0.17, z + 0.1);
    ball(g, 0.07, mat('#f0a020'), x + 0.25, 0.17, z + 0.18);
  } else if (season === '여름') {
    cyl(g, 0.03, 1.3, mat('#f4f4f8'), x, 0, z, true);
    cone(g, 0.75, 0.32, mat('#3cb0e0'), x, 1.4, z);
    cone(g, 0.36, 0.16, mat('#ffffff'), x, 1.5, z);
    box(g, 0.9, 0.05, 0.4, mat('#ffd23d'), x + 0.35, 0.18, z + 0.2);
    for (const k of [0, 0.7]) box(g, 0.05, 0.18, 0.36, mat('#8a6238'), x + k, 0, z + 0.2);
    ball(g, 0.18, mat('#2f8a3e'), x - 0.4, 0.2, z + 0.25, true);
    cyl(g, 0.13, 0.04, mat('#ff5a5a'), x + 0.2, 0.23, z + 0.2);
  } else if (season === '가을') {
    for (const [dx, dz, s] of [[0, 0, 0.24], [0.42, 0.16, 0.17], [0.2, 0.38, 0.13]]) {
      ball(g, s, mat('#f08a2a'), x + dx, s * 0.8, z + dz, true).scale.y = s * 1.55;
      box(g, 0.05, 0.1, 0.05, mat('#4a7a3a'), x + dx, s * 1.5, z + dz);
    }
    box(g, 0.6, 0.36, 0.4, mat('#e0bc5a'), x - 0.45, 0.04, z - 0.15);
    box(g, 0.05, 0.38, 0.42, mat('#a8803a'), x - 0.45, 0.035, z - 0.15, false);
  } else {
    /* 눈사람 */
    const w = mat('#ffffff'), ink = mat('#2a2230');
    ball(g, 0.3, w, x + 0.55, 0.3, z + 0.2, true);
    ball(g, 0.21, w, x + 0.55, 0.7, z + 0.2, true);
    const nose = cone(g, 0.04, 0.18, mat('#f08a2a'), x + 0.55, 0.7, z + 0.45);
    nose.rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) { box(g, 0.04, 0.05, 0.03, ink, x + 0.55 + s * 0.07, 0.74, z + 0.39, false); box(g, 0.34, 0.03, 0.03, mat('#6a4a30'), x + 0.55 + s * 0.4, 0.45, z + 0.2).rotation.z = s * 0.5; }
    box(g, 0.4, 0.08, 0.36, mat('#e0483c'), x + 0.55, 0.52, z + 0.2);
    cyl(g, 0.2, 0.03, ink, x + 0.55, 0.88, z + 0.2);
    cyl(g, 0.13, 0.18, ink, x + 0.55, 0.9, z + 0.2);
    /* 장식 나무 — 전구는 밤에 빛난다 */
    cyl(g, 0.1, 0.3, mat('#7a5232'), x - 0.35, 0, z - 0.2, true);
    [[0.62, 0.8, 0.6], [0.48, 0.66, 1.05], [0.32, 0.54, 1.45]].forEach(([rr, h, y], i) => {
      cone(g, rr, h, mat('#2f7a48'), x - 0.35, y, z - 0.2);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + i;
        ball(g, 0.05, k % 2 ? BULB : mat(['#e0505a', '#ffd23d', '#5b8def'][(k + i) % 3]), x - 0.35 + Math.cos(a) * rr * 0.86, y - h * 0.38, z - 0.2 + Math.sin(a) * rr * 0.86);
      }
    });
    ball(g, 0.11, BULB, x - 0.35, 1.78, z - 0.2);
    for (const [dx, c] of [[-0.75, '#e0505a'], [0.02, '#5b8def']] as const) { box(g, 0.22, 0.18, 0.2, mat(c), x + dx, 0.02, z + 0.3); box(g, 0.05, 0.19, 0.21, mat('#ffd23d'), x + dx, 0.02, z + 0.3, false); }
  }
}

/** 분수 물방울 수 */
const JET = 36;
const JET_AT = new THREE.Matrix4();
function spray(jet: THREE.InstancedMesh, t: number) {
  for (let i = 0; i < JET; i++) {
    /* 사방으로 솟았다가 포물선으로 떨어진다 */
    const k = (t * 0.9 + i * 0.618) % 1;
    const a = (i % 12) * (Math.PI / 6) + Math.floor(i / 12) * 0.26;
    const out = 0.1 + k * (i % 3 === 0 ? 0.35 : 0.62);
    const s = 0.11 * (1 - k * 0.45);
    jet.setMatrixAt(i, JET_AT.makeScale(s, s, s).setPosition(Math.cos(a) * out, k * 3.0 - k * k * 3.4, Math.sin(a) * out));
  }
  jet.instanceMatrix.needsUpdate = true;
}

/* ── 장소 건물 ── */
interface Spot { cx: number; fz: number; lot: Lot; color: string }

const BUILD: Record<PlaceId, (g: THREE.Group, s: Spot, season: Season, r: () => number) => void> = {
  room(g, { cx, fz, color }, season) {
    sideWindows(g, cx, fz, 4.2, 2.8, 1, 0.2, 1.5);
    box(g, 4.2, 1.9, 2.8, mat('#e6dac2', 'siding'), cx, 0, fz - 1.4);
    gable(g, 4.6, 1.2, 3.3, shade(color, 0.85), cx, 1.9, fz - 1.4);
    const ch = box(g, 0.4, 1.0, 0.4, mat('#9a5a44', 'brick'), cx + 1.3, 2.2, fz - 1.9);
    ch.userData.chimney = season === '겨울';
    box(g, 0.5, 0.1, 0.5, mat('#7a4028'), cx + 1.3, 3.15, fz - 1.9);
    windows(g, cx, fz, 3.6, 3, 1, 0.2, 1.5, (c) => c === 1);
    door(g, cx, fz);
    /* 나무 울타리 */
    for (let i = 0; i < 6; i++) box(g, 0.08, 0.36, 0.08, mat('#cdb893', 'wood'), cx - 2.4 + i * 0.2, 0, fz + 0.35, false);
    box(g, 1.1, 0.06, 0.06, mat('#cdb893', 'wood'), cx - 1.9, 0.24, fz + 0.35, false);
  },
  kitchen(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.0, 2.6, 1, 0.2, 1.5);
    box(g, 4.0, 1.8, 2.6, mat('#e9dcbc', 'plaster'), cx, 0, fz - 1.3);
    gable(g, 4.4, 1.1, 3.1, shade(color, 0.9), cx, 1.8, fz - 1.3);
    box(g, 0.45, 1.2, 0.45, mat('#c8c0b8'), cx - 1.2, 2.0, fz - 1.7).userData.chimney = true;
    windows(g, cx, fz, 3.4, 3, 1, 0.2, 1.5, (c) => c === 1);
    /* 줄무늬 차양 */
    for (let i = 0; i < 4; i++) box(g, 0.3, 0.08, 0.6, mat(i % 2 ? '#ffffff' : color), cx + 0.95 + i * 0.3, 1.2, fz + 0.3, false).rotation.x = -0.25;
    door(g, cx - 0.2, fz, 0.7, 1.05, '#9a5a30');
  },
  lang(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.4, 2.8, 2, 0.2, 1.3);
    box(g, 4.4, 2.9, 2.8, mat('#b9806a', 'brick'), cx, 0, fz - 1.4);
    flatRoof(g, 4.6, 3.0, color, cx, 2.9, fz - 1.4, [['ac', -1.6, -0.8], ['vent', 1.7, -0.9], ['plant', 1.4, 0.9]]);
    windows(g, cx, fz, 4.0, 4, 2, 0.2, 1.3, (c, rr) => rr === 0 && (c === 1 || c === 2));
    band(g, cx, fz, 3.0, 2.45, color);
    door(g, cx, fz, 0.9, 1.1, '#3a6a9a');
    /* 지붕 위 글자 블록 A·B·C */
    ['#e0505a', '#f0b43c', '#5b8def'].forEach((c, i) => box(g, 0.55, 0.55, 0.55, mat(c), cx - 0.75 + i * 0.75, 3.15, fz - 1.4).rotation.y = (i - 1) * 0.25);
  },
  classroom(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 5.2, 2.8, 2, 0.15, 1.25);
    box(g, 5.2, 2.6, 2.8, mat('#c4a088', 'brick'), cx, 0, fz - 1.4);
    flatRoof(g, 5.4, 3.0, color, cx, 2.6, fz - 1.4, [['solar', -1.75, -0.3], ['ac', 1.9, -0.7], ['ac', 1.15, -0.7], ['plant', 1.8, 0.7]]);
    windows(g, cx, fz, 4.8, 6, 2, 0.15, 1.25, (c, rr) => rr === 0 && (c === 2 || c === 3));
    /* 시계탑 */
    box(g, 1.2, 3.8, 1.2, mat('#dcd0bc', 'stone'), cx, 0, fz - 1.0);
    put(g, UNIT_CONE4, mat(color, 'tile'), 1.5, 0.9, 1.5, cx, 3.8 + 0.45, fz - 1.0);
    const clock = cyl(g, 0.38, 0.08, mat('#ffffff'), cx, 0, fz - 0.4);
    clock.rotation.x = Math.PI / 2; clock.position.y = 3.1;
    box(g, 0.05, 0.28, 0.04, mat('#2a2230'), cx, 3.08, fz - 0.33, false);
    box(g, 0.22, 0.05, 0.04, mat('#2a2230'), cx + 0.09, 3.1, fz - 0.33, false);
    door(g, cx, fz, 1.0, 1.1, '#8a5a38');
    /* 국기봉 */
    cyl(g, 0.04, 2.6, mat('#c8c8d0'), cx + 2.4, 0, fz + 0.2, true);
    box(g, 0.5, 0.32, 0.03, mat('#ffffff'), cx + 2.66, 2.2, fz + 0.2, false);
  },
  field(g, { cx, fz, lot }) {
    const w = lot.w - 0.5;
    const d = lot.h - 0.4;
    const cz = fz - d / 2 + 0.3;
    box(g, w, 0.07, d, mat('#a85a44', 'asphalt'), cx, 0.02, cz, false);
    box(g, w - 0.7, 0.08, d - 0.7, mat('#5f8f48', 'turf'), cx, 0.02, cz, false);
    for (let i = 0; i < 5; i++) box(g, (w - 0.7) / 5, 0.085, d - 0.7, mat(i % 2 ? '#6b9a50' : '#5b8a45', 'turf'), cx - (w - 0.7) / 2 + ((w - 0.7) / 5) * (i + 0.5), 0.02, cz, false);
    const line = mat('#ffffff');
    box(g, 0.05, 0.09, d - 0.9, line, cx, 0.02, cz, false);
    const ring = cyl(g, 0.55, 0.09, line, cx, 0.02, cz);
    ring.scale.set(1.1, 0.09, 1.1);
    cyl(g, 0.48, 0.1, mat('#638f49', 'turf'), cx, 0.02, cz);
    /* 골대 */
    for (const s of [-1, 1]) {
      const gx = cx + s * (w / 2 - 0.55);
      box(g, 0.06, 0.7, 0.06, line, gx, 0, cz - 0.6);
      box(g, 0.06, 0.7, 0.06, line, gx, 0, cz + 0.6);
      box(g, 0.06, 0.06, 1.26, line, gx, 0.7, cz);
    }
    ball(g, 0.12, mat('#ffffff'), cx + 0.5, 0.14, cz + 0.4);
    /* 뒤쪽 관람석 */
    for (let i = 0; i < 3; i++) box(g, w - 1.2, 0.18 * (i + 1), 0.3, mat(i % 2 ? '#5f7ba6' : '#7b93b8'), cx, 0, cz - d / 2 - 0.05 - i * 0.3);
  },
  club(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.0, 2.6, 1, 0.25, 1.5);
    box(g, 4.0, 2.0, 2.6, mat('#dcc8cc', 'plaster'), cx, 0, fz - 1.3);
    flatRoof(g, 4.2, 2.8, color, cx, 2.0, fz - 1.3, [['ac', -1.4, -0.85], ['vent', 0.2, -0.9], ['plant', -0.2, 0.9]]);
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
    sideWindows(g, cx, fz, 4.0, 2.6, 1, 0.35, 1.6);
    box(g, 4.0, 2.4, 2.6, mat('#cfdbe0', 'siding'), cx, 0, fz - 1.3);
    put(g, UNIT_CONE4, mat(shade(color, 0.8), 'tile'), 4.4 * Math.SQRT1_2 * 1.42, 1.1, 3.0 * 1.0, cx, 2.4 + 0.55, fz - 1.3);
    windows(g, cx, fz, 3.6, 3, 1, 0.35, 1.6, (c) => c === 1);
    door(g, cx, fz, 0.8, 1.1, '#3a6a8a');
    /* 나침반 */
    const c = cyl(g, 0.34, 0.07, mat('#ffffff'), cx, 0, fz + 0.05);
    c.rotation.x = Math.PI / 2; c.position.y = 1.75;
    const nd = put(g, UNIT_CONE4, mat('#e0505a'), 0.12, 0.3, 0.04, cx, 1.86, fz + 0.1, false);
    nd.rotation.y = 0;
  },
  library(g, { cx, fz, color }) {
    sideWindows(g, cx, fz - 0.8, 4.0, 2.2, 1, 0.55, 1.6);
    box(g, 4.6, 0.18, 3.2, mat('#d8d0c0', 'stone'), cx, 0, fz - 1.4);
    box(g, 4.4, 0.18, 3.0, mat('#e4dccc', 'stone'), cx, 0.18, fz - 1.45);
    box(g, 4.0, 2.2, 2.2, mat('#ddd4c4', 'stone'), cx, 0.36, fz - 1.9);
    for (const dx of [-1.75, -1.2, -0.65, 0.65, 1.2, 1.75]) cyl(g, 0.13, 2.0, mat('#faf6ee'), cx + dx, 0.36, fz - 0.55); // 가운데는 문이 보이게 비운다
    box(g, 4.3, 0.22, 1.0, mat('#f4eee0', 'stone'), cx, 2.36, fz - 0.75);
    prism(g, 4.4, 0.9, 3.2, mat(color, 'tile'), cx, 2.56, fz - 1.4, true).scale.set(3.2, 0.9, 4.4);
    const dr = new THREE.Group();
    dr.position.y = 0.36;
    door(dr, cx, fz - 0.8, 0.9, 1.3, '#7a4a2a');
    g.add(dr);
    windows(g, cx, fz - 0.8, 3.4, 4, 1, 0.55, 1.6, (c) => c === 1 || c === 2);
  },
  park(g, { cx, fz, lot }, season, r) {
    const d = lot.h - 0.3;
    const cz = fz - d / 2 + 0.3;
    box(g, lot.w - 0.3, 0.06, d, mat(season === '겨울' ? '#e6ebee' : shade(GRASS[season], 1.06), 'turf'), cx, 0.02, cz, false);
    /* 연못과 분수 */
    const stone = mat('#bcb5a8', 'stone');
    cyl(g, 1, 0.13, stone, cx - 0.6, 0.02, cz - 0.2).scale.set(2.1, 0.13, 1.5);
    cyl(g, 0.9, 0.1, season === '겨울' ? mat('#cfdfe6') : WATER, cx - 0.6, 0.055, cz - 0.2).scale.set(1.9, 0.1, 1.3);
    cyl(g, 0.12, 0.4, stone, cx - 0.6, 0.05, cz - 0.2);
    cyl(g, 0.34, 0.08, stone, cx - 0.6, 0.42, cz - 0.2);
    if (season !== '겨울') cyl(g, 0.29, 0.03, WATER, cx - 0.6, 0.48, cz - 0.2);
    if (season === '겨울') put(g, UNIT_CONE, mat('#e4f4ff'), 0.3, 0.5, 0.3, cx - 0.6, 0.74, cz - 0.2); // 얼어붙은 분수
    else {
      const jet = new THREE.InstancedMesh(UNIT_CORE, mat('#d4f0ff'), JET);
      jet.position.set(cx - 0.6, 0.5, cz - 0.2);
      jet.frustumCulled = false;
      jet.userData.fountain = true;
      g.add(jet);
    }
    /* 길 */
    box(g, 0.6, 0.075, d * 0.6, mat('#c9b48e', 'paver'), cx + 1.2, 0.02, cz + d * 0.2, false);
    /* 벤치 */
    for (const bx of [cx + 0.4, cx + 2.0]) {
      for (const k of [-0.1, 0, 0.1]) rbox(g, 0.8, 0.04, 0.085, mat('#8c6240', 'wood'), bx, 0.28, cz + 1.1 + k);
      for (const k of [0.38, 0.5]) rbox(g, 0.8, 0.08, 0.035, mat('#8c6240', 'wood'), bx, k, cz + 1.26);
      box(g, 0.06, 0.28, 0.25, mat('#4a4a50'), bx - 0.32, 0, cz + 1.1);
      box(g, 0.06, 0.28, 0.25, mat('#4a4a50'), bx + 0.32, 0, cz + 1.1);
    }
    tree(g, cx - 2.2, cz - 1.4, season, r, 1.25);
    tree(g, cx + 2.2, cz - 1.5, season, r, 1.15);
    tree(g, cx + 0.8, cz - 1.7, season, r, 1.0);
    if (season !== '겨울') tree(g, cx - 2.3, cz + 1.2, season, r, 0.9);
    corner(g, season, cx - 1.75, cz + 1.25);
  },
  market(g, { cx, fz }, _s, r) {
    const cols = ['#b0433f', '#c9963c', '#477f94'];
    for (let i = 0; i < 3; i++) {
      const sx = cx - 1.7 + i * 1.7;
      const sz = fz - 1.2;
      for (const [dx, dz] of [[-0.65, -0.5], [0.65, -0.5], [-0.65, 0.5], [0.65, 0.5]]) box(g, 0.07, 1.35, 0.07, mat('#6a5040'), sx + dx, 0, sz + dz);
      for (let k = 0; k < 4; k++) {
        const a = box(g, 0.36, 0.06, 1.25, mat(k % 2 ? '#efe9dc' : cols[i], 'cloth'), sx - 0.54 + k * 0.36, 1.35, sz + 0.06);
        a.rotation.x = -0.28;
      }
      box(g, 1.3, 0.55, 0.8, mat('#9a7450', 'wood'), sx, 0, sz);
      const fruit = ['#b8362e', '#dc8a24', '#6f9a3c', '#dcbc4a'];
      for (let k = 0; k < 6; k++) {
        /* 상자마다 과일이 수북하다 */
        const c = mat(fruit[Math.floor(r() * fruit.length)]), bx = sx - 0.43 + (k % 3) * 0.43, bz = sz - 0.16 + Math.floor(k / 3) * 0.36;
        for (const [dx, dz, dy] of [[-0.1, -0.07, 0], [0.1, -0.07, 0], [0, 0.07, 0.01], [-0.12, 0.08, 0], [0.12, 0.08, 0], [0, 0, 0.09]]) put(g, UNIT_CORE, c, 0.14, 0.14, 0.14, bx + dx, 0.6 + dy, bz + dz);
      }
    }
    box(g, 5.0, 1.4, 0.8, mat('#b08a72', 'brick'), cx, 0, fz - 3.2);
  },
  welfare(g, { cx, fz, color }) {
    sideWindows(g, cx, fz - 0.1, 4.4, 2.6, 2, 0.2, 1.25);
    box(g, 4.4, 2.7, 2.6, mat('#d3ddd6', 'plaster'), cx, 0, fz - 1.4);
    flatRoof(g, 4.6, 2.8, color, cx, 2.7, fz - 1.4, [['plant', -1.5, 0.75], ['plant', 1.5, 0.75], ['solar', -1.35, -0.4], ['hatch', 1.5, -0.6]]);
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
    sideWindows(g, cx, fz, 4.0, 2.8, 3, 1.2, 1.05);
    box(g, 4.0, 4.4, 2.8, mat('#c3bfca', 'plaster'), cx, 0, fz - 1.4);
    flatRoof(g, 4.2, 3.0, color, cx, 4.4, fz - 1.4, [['ac', 0.4, -0.9], ['ac', 1.2, -0.9], ['vent', 0.4, -0.1]]);
    windows(g, cx, fz, 3.6, 4, 3, 1.2, 1.05);
    box(g, 3.6, 0.9, 0.08, GLASS, cx, 0.15, fz + 0.02, false);
    band(g, cx, fz, 3.6, 1.0, color);
    door(g, cx, fz, 1.0, 0.9, '#4a4a6a');
    box(g, 1.6, 0.6, 0.12, mat(color), cx, 4.6, fz - 0.6);
    box(g, 0.8, 0.5, 0.8, mat('#b8b0d0'), cx - 1.1, 4.6, fz - 2.0);
  },
  maker(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.4, 2.8, 1, 0.3, 1.3);
    box(g, 4.4, 1.8, 2.8, mat('#b9c6ca', 'siding'), cx, 0, fz - 1.4);
    for (let i = 0; i < 3; i++) prism(g, 1.47, 0.8, 2.9, mat(shade(color, 0.85), 'siding'), cx - 1.47 + i * 1.47, 1.8, fz - 1.4, true).scale.set(2.9, 0.8, 1.47);
    windows(g, cx, fz, 4.0, 4, 1, 0.3, 1.3, (c) => c === 1 || c === 2);
    /* 큰 셔터 문 */
    box(g, 1.5, 1.3, 0.08, mat('#8a96a0'), cx, 0, fz + 0.03, false);
    for (let i = 1; i < 6; i++) box(g, 1.5, 0.03, 0.1, mat('#6a7680'), cx, i * 0.22, fz + 0.04, false);
    /* 톱니바퀴 */
    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 10, 28), mat('#b98a3a', 'none', true));
    gear.position.set(cx + 1.5, 1.45, fz + 0.1);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; box(gear, 0.13, 0.12, 0.14, mat('#b98a3a', 'none', true), Math.cos(a) * 0.4, Math.sin(a) * 0.4 - 0.06, 0).rotation.z = a; }
    cyl(gear, 0.08, 0.16, mat('#8a6a30', 'none', true), 0, -0.08, 0).rotation.x = Math.PI / 2;
    gear.userData.gear = true;
    g.add(gear);
    box(g, 0.35, 1.2, 0.35, mat('#9aa4ac'), cx - 1.7, 1.8, fz - 2.3).userData.chimney = true;
  },
  media(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.2, 2.8, 2, 0.3, 1.25);
    box(g, 4.2, 2.9, 2.8, mat('#d6d2ce', 'plaster'), cx, 0, fz - 1.4);
    flatRoof(g, 4.4, 3.0, color, cx, 2.9, fz - 1.4, [['ac', -0.5, -0.95], ['ac', 0.3, -0.95], ['hatch', -0.4, 0.5]]);
    box(g, 2.6, 1.3, 0.1, mat('#2a2a30'), cx - 0.4, 1.35, fz + 0.03);
    box(g, 2.4, 1.1, 0.06, SCREEN, cx - 0.4, 1.45, fz + 0.09, false);
    windows(g, cx + 1.55, fz, 0.8, 1, 2, 0.3, 1.25);
    door(g, cx + 1.55, fz, 0.7, 1.0, '#7a2a2a');
    /* 위성 접시와 안테나 */
    const dish = put(g, UNIT_CONE, mat('#e8e8ec'), 0.9, 0.35, 0.9, cx + 1.0, 3.45, fz - 1.6);
    dish.rotation.x = Math.PI * 0.75;
    dish.userData.dish = true;
    cyl(g, 0.04, 1.4, mat('#9aa0a8'), cx - 1.4, 3.1, fz - 1.8, true);
    ball(g, 0.08, mat('#e0505a'), cx - 1.4, 4.55, fz - 1.8).userData.blink = true;
  },
  parttime(g, { cx, fz, color }) {
    sideWindows(g, cx, fz, 4.4, 2.6, 1, 0.2, 1.5);
    box(g, 4.4, 2.0, 2.6, mat('#a8705c', 'brick'), cx, 0, fz - 1.3);
    flatRoof(g, 4.6, 2.8, color, cx, 2.0, fz - 1.3, [['solar', -1.4, -0.3], ['ac', 0.6, -0.8], ['ac', 1.5, -0.8], ['vent', 1.6, 0.3]]);
    box(g, 3.4, 1.25, 0.06, GLASS, cx - 0.4, 0.2, fz + 0.02, false);
    door(g, cx + 1.6, fz, 0.7, 1.1, '#4a6a4a');
    band(g, cx, fz, 4.4, 1.6, '#3cb06a');
    for (let i = 0; i < 7; i++) box(g, 0.5, 0.06, 0.55, mat(i % 2 ? '#ffffff' : '#3cb06a'), cx - 1.5 + i * 0.5, 1.45, fz + 0.3, false).rotation.x = -0.3;
    /* 앞의 파라솔 탁자 */
    cyl(g, 0.03, 0.9, mat('#8a8a90'), cx - 2.6, 0, fz + 0.4, true);
    put(g, UNIT_CONE, mat('#f0b43c'), 0.9, 0.3, 0.9, cx - 2.6, 1.0, fz + 0.4);
  },
};

/** 아직 열리지 않은 곳 — 앞으로 들어설 건물이 반투명하게 보이고 둘레에 공사 가림막 */
const GHOST = markShared(new THREE.MeshLambertMaterial({ color: '#6fa8d4', transparent: true, opacity: 0.3, depthWrite: false, emissive: '#2f6fa8', emissiveIntensity: 0.25 }));
const GHOST_LINE = new THREE.LineBasicMaterial({ color: '#4a7fae', transparent: true, opacity: 0.85 });
const EDGES = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
function construction(g: THREE.Group, spot: Spot, id: PlaceId, season: Season, r: () => number) {
  const { fz, lot } = spot;
  const ghost = new THREE.Group();
  BUILD[id](ghost, spot, season, r);
  /* 설계도처럼 — 옅은 유리 면에 밝은 선. 창틀·기와 같은 잔 조각은 선을 긋지 않는다 */
  const line: number[] = [];
  const v = new THREE.Vector3();
  const size = new THREE.Vector3();
  const small: THREE.Object3D[] = [];
  ghost.updateMatrixWorld(true);
  ghost.traverse((c) => {
    const m = c as THREE.Mesh;
    c.userData = {};
    if (!m.isMesh) return;
    if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) { small.push(m); return; }
    m.geometry.computeBoundingBox();
    m.geometry.boundingBox!.getSize(size).multiply(m.scale);
    if ([size.x, size.y, size.z].filter((k) => k > 0.3).length < 2) { small.push(m); return; }
    m.material = GHOST;
    m.castShadow = false;
    m.receiveShadow = false;
    let e = EDGES.get(m.geometry);
    if (!e) { e = new THREE.EdgesGeometry(m.geometry, 30); EDGES.set(m.geometry, e); }
    const at = e.getAttribute('position');
    for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld); line.push(v.x, v.y, v.z); }
  });
  for (const m of small) m.parent?.remove(m);
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  ghost.add(new THREE.LineSegments(lines, GHOST_LINE));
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
  for (const x of [x0 + 0.35, x1 - 0.35]) put(g, UNIT_CONE, mat('#f07a2a'), 0.24, 0.38, 0.24, x, 0.19, z1 + 0.35);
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
  forest: Forest;
  animated: THREE.Object3D[];
  cars: Car[];
  /** 굴뚝 연기 */
  smoke: { sp: THREE.Sprite; from: THREE.Vector3; phase: number }[];
  /** 거리마다 걷는 사람이 다니는 줄(z)과 좌우 끝 */
  walks: { z: number; min: number; max: number }[];
}

export function buildTown(layout: TownLayout, o: TownOpts): Town {
  const root = new THREE.Group();
  const r = rng(77);
  const season = o.season;

  /* 땅 — 지도 밖까지 넓게 깔아 가장자리가 비지 않게 */
  const ground = new THREE.Mesh(patchy(new THREE.PlaneGeometry(220, 220, 90, 90)), new THREE.MeshLambertMaterial({ map: grassTexture(GRASS[season], 46), vertexColors: true }));
  ground.userData.own = true;
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const flowing: THREE.Object3D[] = [];
  /* 큰길과 거리 — 칸 줄을 이어 큰 판으로 */
  const asphalt = mat('#55565a', 'asphalt');
  const curb = mat('#aaa59b', 'stone');
  const lane = mat('#dedacd', 'asphalt');
  const tiles = layout.tiles;
  const at = (x: number, y: number) => tiles[y * MAP_W + x];
  /* 세로 큰길(왼쪽) */
  let avX0 = MAP_W, avX1 = -1;
  for (let x = 0; x < MAP_W; x++) if (at(x, 0) === T.Avenue) { avX0 = Math.min(avX0, x); avX1 = Math.max(avX1, x); }
  if (avX1 >= 0) {
    box(root, avX1 - avX0 + 1, 0.05, MAP_H + 160, asphalt, toX(avX0) + (avX1 - avX0 + 1) / 2, 0, 0, false);
    box(root, 0.18, 0.09, MAP_H + 160, curb, toX(avX0) - 0.09, 0, 0, false);
    box(root, 0.18, 0.09, MAP_H + 160, curb, toX(avX1 + 1) + 0.09, 0, 0, false);
    for (let z = -MAP_H / 2 - 50; z < MAP_H / 2 + 30; z += 1.6) box(root, 0.08, 0.055, 0.7, lane, toX(avX0) + (avX1 - avX0 + 1) / 2, 0.005, z, false);
  }
  /* 가로 거리 — 같은 줄의 거리 칸을 한 판으로 */
  const rows: number[] = [];
  for (let y = 0; y < MAP_H; y++) if (at(MAP_W - 2, y) === T.Street) rows.push(y);
  for (let i = 0; i < rows.length; i++) {
    const y = rows[i];
    if (i > 0 && rows[i - 1] === y - 1) continue;
    const h = rows[i + 1] === y + 1 ? 2 : 1;
    const x0 = avX1 + 1;
    const w = MAP_W - x0 + 50;
    box(root, w, 0.05, h, asphalt, toX(x0) + w / 2, 0, toZ(y) + h / 2, false);
    box(root, w, 0.09, 0.16, curb, toX(x0) + w / 2, 0, toZ(y) - 0.08, false);
    box(root, w, 0.09, 0.16, curb, toX(x0) + w / 2, 0, toZ(y + h) + 0.08, false);
    for (let x = toX(x0) + 0.8; x < MAP_W / 2 + 40; x += 1.6) box(root, 0.7, 0.055, 0.08, lane, x, 0.005, toZ(y) + h / 2, false);
    /* 거리 남쪽 보도 */
    box(root, w, 0.07, 0.55, mat('#bdb5a6', 'paver'), toX(x0) + w / 2, 0, toZ(y + h) + 0.44, false);
    /* 큰길과 만나는 곳의 건널목 */
    for (let k = 0; k < 5; k++) box(root, 0.5, 0.056, 0.16, lane, toX(x0) + 0.35, 0.005, toZ(y) + 0.2 + k * 0.4, false);
  }

  /* 신호등과 거리 살림 */
  for (const [i, y] of rows.entries()) if (i === 0 || rows[i - 1] !== y - 1) streetFurniture(root, toX(avX1 + 1), toZ(y + 2), r);
  if (avX1 >= 0) busStop(root, toX(avX0) - 0.95, toZ(16));

  /* 마을 남쪽 강과 다리 */
  {
    const rz = MAP_H / 2 + 5.5;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(240, 5), season === '겨울' ? mat('#cfdfe6') : WATER);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.01, rz);
    water.receiveShadow = true;
    root.add(water);
    for (const s2 of [-1, 1]) box(root, 240, 0.08, 0.8, mat(season === '겨울' ? '#eef2f4' : '#c8b68c'), 0, 0, rz + s2 * 2.8, false);
    const ripple = mat(season === '겨울' ? '#e4f0f8' : '#8fb8c4');
    const rr = rng(9);
    const waves = new THREE.Group();
    for (let i = 0; i < 70; i++) box(waves, 0.6 + rr() * 1.2, 0.02, 0.06, ripple, (rr() - 0.5) * 90, 0.01, rz + (rr() - 0.5) * 3.6, false);
    waves.userData.flow = true;
    root.add(markLive(bake(waves)));
    flowing.push(waves);
    if (avX1 >= 0) {
      const mid = toX(avX0) + (avX1 - avX0 + 1) / 2;
      const w2 = avX1 - avX0 + 1;
      box(root, w2 + 0.6, 0.25, 6.4, mat('#a8a49a', 'stone'), mid, 0, rz, false);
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
  const animated: THREE.Object3D[] = flowing;
  const smoke: Town['smoke'] = [];
  const pools: { x: number; z: number; w: number; d: number }[] = [];
  const bulbs: number[] = [];
  for (const pl of PLACES) {
    const lot = layout.lots[pl.id];
    const cx = toX(lot.x + lot.w / 2);
    const fz = toZ(lot.y + lot.h) - 0.55;
    const g = new THREE.Group();
    g.userData.place = pl.id;
    /* 보도 */
    box(g, lot.w, 0.06, lot.h, mat('#c3b9a8', 'paver'), cx, 0, toZ(lot.y + lot.h / 2), false);
    const spot = { cx, fz, lot, color: natural(pl.color) };
    /* 건물은 칸보다 조금 크게 — 앞면 가운데를 기준으로 키운다 */
    const b = new THREE.Group();
    const isOpen = o.open.has(pl.id);
    if (isOpen) BUILD[pl.id](b, spot, season, r); else construction(b, spot, pl.id, season, r);
    const big = pl.id === 'field' || pl.id === 'park' ? [1, 1, 1] : [1.1, 1.22, 1.1];
    b.scale.set(big[0], big[1], big[2]);
    b.position.set(cx * (1 - big[0]), 0, fz * (1 - big[2]));
    g.add(b);
    /* 뒤뜰 덤불 */
    if (pl.id !== 'park' && pl.id !== 'field') for (const dx of [-lot.w / 2 + 0.5, lot.w / 2 - 0.5]) bush(g, 0.42, season === '겨울' ? '#8fa19a' : shade(GRASS[season], 0.8), cx + dx, 0.26, toZ(lot.y) + 0.5);
    root.add(g);
    buildings[pl.id] = g;
    const bb = new THREE.Box3().setFromObject(g);
    top[pl.id] = bb.max.y;
    signAt[pl.id] = new THREE.Vector3(cx, bb.max.y + 0.35, fz - 1.0);
    front[pl.id] = new THREE.Vector3(cx, 0, fz);
    g.traverse((c) => {
      const u = c.userData;
      if (u.chimney) {
        const from = c.getWorldPosition(new THREE.Vector3());
        from.y += c.scale.y * big[1] / 2 + 0.1;
        for (let k = 0; k < 4; k++) {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: shapeTexture('smoke'), transparent: true, depthWrite: false }));
          sp.position.copy(from);
          g.add(markLive(sp));
          smoke.push({ sp, from, phase: k / 4 });
        }
      } else if (u.fountain || u.spin || u.gear || u.dish || u.blink) animated.push(markLive(c));
    });
    for (const a of animated) if (a.userData.spin || a.userData.gear) bake(a);
    markLive(bake(g, { ground: true, snow: season === '겨울' }));
    if (isOpen && pl.id !== 'park' && pl.id !== 'field') pools.push({ x: cx, z: fz + 0.7, w: 3.6, d: 1.9 });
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
    pools.push({ x: lx + 0.3, z: lz + 0.2, w: 4.2, d: 3.6 });
    bulbs.push(lx + 0.3, 1.8, lz);
  }

  /* 집 옆 꽃밭 — 관심 분야 소품과 트로피 */
  const flowerCols = ['#d8637c', '#e4b63c', '#f2efe6', '#9a78c4'];
  let fx0 = MAP_W, fx1 = -1, fy0 = MAP_H, fy1 = -1;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (at(x, y) !== T.Flower) continue;
    fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y);
    if (season === '겨울') continue;
    for (let k = 0; k < 2; k++) ball(root, 0.075, mat(flowerCols[Math.floor(r() * flowerCols.length)]), toX(x + 0.25 + r() * 0.5), 0.12, toZ(y + 0.25 + r() * 0.5));
  }
  if (fx1 >= 0) {
    const w = fx1 - fx0 + 1;
    const d = fy1 - fy0 + 1;
    box(root, w, 0.05, d, mat(season === '겨울' ? '#f2f6f8' : shade(GRASS[season], 0.9), 'turf'), toX(fx0) + w / 2, 0.005, toZ(fy0) + d / 2, false);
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
        const cup = put(root, UNIT_CONE, gold, 0.42, 0.36, 0.42, x, 0.52, z);
        cup.rotation.x = Math.PI;
        animated.push(cup);
        cup.userData.shine = true;
        markLive(cup);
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

  /* 나무 — 지도에 찍힌 자리(보도에 붙은 줄은 한 걸음 물린다) + 지도 밖 둘레 */
  const spots: TreeSpot[] = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (at(x, y) === T.Tree) spots.push(treeSpot(toX(x + 0.5), toZ(y + (y > 0 && at(x, y - 1) === T.Street ? 1.15 : 0.5)), season, r, 1.15));
  }
  for (let i = 0; i < 150; i++) {
    const side = i % 4;
    const a = r();
    const d = 1.2 + r() * 9;
    let x = 0, z = 0;
    if (side === 0) { x = -MAP_W / 2 - 10 + a * (MAP_W + 20); z = -MAP_H / 2 - 1.2 - (d - 1.2) * 2.6; }
    else if (side === 1) { x = MAP_W / 2 + d; z = -MAP_H / 2 + a * MAP_H; }
    else if (side === 2) { x = -MAP_W / 2 - d - 0.5; z = -MAP_H / 2 + a * MAP_H; }
    else { x = -MAP_W / 2 + a * MAP_W; z = MAP_H / 2 + 9.5 + d; }
    if (Math.abs(x - toX(avX0 + 1)) < 1.6) continue;
    /* 거리는 지도 오른쪽 밖으로도 이어진다 — 길 위에는 심지 않는다 */
    if (side === 1 && rows.some((y) => Math.abs(z - toZ(y + 0.5)) < 1.5)) continue;
    spots.push(treeSpot(x, z, season, r, 1.3));
  }
  const forest = new Forest(spots, season);
  root.add(markLive(forest.root));
  meadow(root, season, (x, z) => {
    const tx = Math.floor(x + MAP_W / 2), ty = Math.floor(z + MAP_H / 2);
    if (tx < 0 || tx >= MAP_W || ty < 0 || ty >= MAP_H) return z < MAP_H / 2 + 2 && Math.abs(x - toX(avX0 + 1)) > 1.6 && !(tx >= MAP_W && rows.some((y) => Math.abs(z - toZ(y + 0.5)) < 1.5));
    return at(tx, ty) === T.Grass && (ty === 0 || at(tx, ty - 1) !== T.Street);
  });
  /* 구역 이름표 자리 — 지도 왼쪽 끝 */
  const districtAt = layout.districtSigns.map((d) => ({ id: d.id, at: new THREE.Vector3(toX(avX0) + (avX1 - avX0 + 1) / 2, 0.3, toZ(d.y + 2.5)) }));
  /* 구역 이름 앞 안내판(구역 색) */
  for (const d of layout.districtSigns) {
    const dist = DISTRICTS.find((x) => x.id === d.id)!;
    signpost(root, natural(dist.color, 0.8), toX(d.x + 1.4), toZ(d.y + 4));
  }

  /* 자동차 — 거리마다 오가고, 큰길에는 버스도 */
  const cars: Car[] = [];
  const streetTops = rows.filter((y, i) => i === 0 || rows[i - 1] !== y - 1);
  streetTops.forEach((y, i) => {
    for (const dir of [1, -1] as const) {
      const obj = makeCar(CAR_COLORS[(i * 2 + (dir > 0 ? 0 : 1)) % CAR_COLORS.length]);
      headlight(obj, POOL, 0.95);
      root.add(obj);
      cars.push({ obj, axis: 'x', lane: toZ(y) + (dir > 0 ? 1.5 : 0.5), dir, min: toX(avX1 + 1) - 1, max: MAP_W / 2 + 14, speed: 2.2 + r() * 1.2, at: r(), length: 0.95 });
    }
  });
  if (avX1 >= 0) {
    const mid = toX(avX0) + (avX1 - avX0 + 1) / 2;
    cars.push({ obj: makeCar('#3f7a55', true), axis: 'z', lane: mid - 0.5, dir: 1, min: -MAP_H / 2 - 24, max: MAP_H / 2 + 14, speed: 2.4, at: 0.2, length: 1.9 });
    cars.push({ obj: makeCar(CAR_COLORS[1]), axis: 'z', lane: mid + 0.5, dir: -1, min: -MAP_H / 2 - 24, max: MAP_H / 2 + 14, speed: 3.2, at: 0.6, length: 0.95 });
    cars.push({ obj: makeCar(CAR_COLORS[2]), axis: 'z', lane: mid - 0.5, dir: 1, min: -MAP_H / 2 - 24, max: MAP_H / 2 + 14, speed: 3.0, at: 0.75, length: 0.95 });
    for (const c of cars.slice(-3)) { headlight(c.obj, POOL, c.length); root.add(c.obj); }
  }
  /* 불빛 웅덩이와 전구의 번짐 */
  POOL.map = HALO.map = glowTexture();
  const lights = new THREE.InstancedMesh(UNIT_FLOOR, POOL, pools.length);
  const m4 = new THREE.Matrix4();
  pools.forEach((q, i) => lights.setMatrixAt(i, m4.makeScale(q.w, 1, q.d).setPosition(q.x, 0.12, q.z)));
  lights.frustumCulled = false;
  root.add(lights);
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3));
  root.add(new THREE.Points(halo, HALO));

  const walks = streetTops.map((y) => ({ z: toZ(y + 2) + 0.42, min: toX(avX1 + 1) + 1.2, max: MAP_W / 2 + 3 }));
  bake(root);
  return { root, hits, buildings, signAt, front, top, districtAt, forest, animated, cars, smoke, walks };
}

/** 살아 있는 것들 — 톱니바퀴·분수·연기·강물 */
export function animateTown(town: Town, t: number) {
  for (const a of town.animated) {
    const u = a.userData;
    if (u.spin) a.rotation.y = t * 1.2;
    else if (u.gear) a.rotation.z = t * 1.5;
    else if (u.dish) a.rotation.z = Math.sin(t * 0.5) * 0.4;
    else if (u.fountain) spray(a as THREE.InstancedMesh, t);
    else if (u.blink) a.visible = Math.floor(t * 1.5) % 2 === 0;
    else if (u.bob !== undefined) a.position.y = 0.72 + Math.sin(t * 2 + u.bob) * 0.06;
    else if (u.shine) a.rotation.y = t * 0.8;
    else if (u.flow) a.position.x = Math.sin(t * 0.25) * 2.5;
  }
  for (const s of town.smoke) {
    const k = (t * 0.22 + s.phase) % 1;
    s.sp.position.set(s.from.x + k * 0.5 + Math.sin(t + s.phase * 6) * 0.06, s.from.y + k * 1.5, s.from.z);
    s.sp.scale.setScalar(0.25 + k * 0.6);
    s.sp.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.7;
  }
}

/** 거리마다 신호등·우체통·소화전·쓰레기통 */
function streetFurniture(g: THREE.Object3D, x0: number, south: number, r: () => number) {
  const dark = mat('#4a4e58');
  const tx = x0 + 0.45;
  const tz = south + 0.5;
  cyl(g, 0.05, 1.7, dark, tx, 0, tz, true);
  box(g, 0.24, 0.62, 0.2, mat('#2e323c'), tx, 1.6, tz);
  ['#ff5a4a', '#ffc83c', '#46d07a'].forEach((c, i) => ball(g, 0.075, mat(c), tx, 2.1 - i * 0.19, tz + 0.09));
  const at = [6.6, 13.4, 20.2, 27].map((x) => toX(x) + r() * 1.2);
  const z = south + 0.86;
  /* 우체통 */
  rbox(g, 0.32, 0.5, 0.26, mat('#b5382f', 'none', true), at[0], 0.12, z);
  rbox(g, 0.35, 0.1, 0.29, mat('#98302a', 'none', true), at[0], 0.6, z, true, 0.045);
  box(g, 0.2, 0.04, 0.02, mat('#2a2230'), at[0], 0.5, z + 0.13, false);
  /* 소화전 */
  cyl(g, 0.09, 0.3, mat('#f0a030'), at[1], 0, z, true);
  ball(g, 0.1, mat('#d88420'), at[1], 0.32, z);
  /* 화분 */
  rbox(g, 0.9, 0.24, 0.32, mat('#94765a', 'wood'), at[2], 0, z);
  for (const k of [-0.28, 0, 0.28]) bush(g, 0.19, k ? '#5d8a44' : '#7b9e52', at[2] + k, 0.32, z);
  /* 분리수거함 */
  ['#3f6699', '#4b7f58', '#b8903c'].forEach((c, i) => {
    rbox(g, 0.26, 0.4, 0.26, mat(c), at[3] + i * 0.32, 0, z);
    box(g, 0.28, 0.06, 0.28, mat(shade(c, 0.75)), at[3] + i * 0.32, 0.4, z);
  });
}

function busStop(g: THREE.Object3D, x: number, z: number) {
  const pole = mat('#5a606c');
  box(g, 1.1, 0.06, 2.4, mat('#d6d0c4'), x, 0, z, false);
  for (const dz of [-1, 1]) for (const dx of [-0.42, 0.42]) box(g, 0.06, 1.5, 0.06, pole, x + dx, 0, z + dz);
  box(g, 1.15, 0.08, 2.4, mat('#4b7f64'), x, 1.5, z);
  box(g, 0.05, 0.9, 1.9, GLASS, x - 0.42, 0.4, z, false);
  box(g, 0.32, 0.07, 1.4, mat('#a06a3a'), x - 0.18, 0.34, z);
  cyl(g, 0.04, 1.9, pole, x + 0.4, 0, z + 1.5, true);
  box(g, 0.44, 0.44, 0.06, mat('#3c78e0'), x + 0.4, 1.7, z + 1.5);
  box(g, 0.26, 0.16, 0.08, mat('#ffffff'), x + 0.4, 1.84, z + 1.5, false);
}

function signpost(g: THREE.Object3D, color: string, x: number, z: number) {
  for (const s of [-0.55, 0.55]) box(g, 0.09, 1.0, 0.09, mat('#7a5c40', 'wood'), x + s, 0, z);
  box(g, 1.4, 0.55, 0.08, mat(color, 'wood'), x, 0.42, z);
  box(g, 1.2, 0.08, 0.1, mat('#ffffff'), x, 0.74, z, false);
  box(g, 0.8, 0.08, 0.1, mat('#ffffff'), x, 0.58, z, false);
  prism(g, 1.6, 0.22, 0.36, mat(shade(color, 0.75)), x, 1.0, z);
}

/** 풀밭의 잔풀·들꽃·낙엽·눈더미 */
function meadow(g: THREE.Object3D, season: Season, ok: (x: number, z: number) => boolean) {
  const r = rng(31);
  const stem = mat(shade(GRASS[season], 0.8));
  const bloom = season === '봄' ? ['#f4f1e8', '#e4bc4a', '#dc8aa4'] : season === '여름' ? ['#f4f1e8', '#e4bc4a', '#9c80c8'] : ['#c9752e', '#b04e2c', '#d3a03a'];
  for (let i = 0; i < 900; i++) {
    const x = (r() - 0.5) * (MAP_W + 12), z = (r() - 0.5) * (MAP_H + 10);
    if (!ok(x, z)) continue;
    if (season === '겨울') { if (i % 4 === 0) ball(g, 0.5, mat('#f4f8fb'), x, 0, z).scale.set(0.5 + r() * 0.7, 0.16, 0.4 + r() * 0.4); continue; }
    if (i % 3 === 0) {
      const c = mat(bloom[Math.floor(r() * bloom.length)]);
      if (season === '가을') box(g, 0.16, 0.02, 0.12, c, x, 0.01, z, false).rotation.y = r() * 3;
      else { box(g, 0.03, 0.14, 0.03, stem, x, 0, z, false); put(g, UNIT_CORE, c, 0.09, 0.08, 0.09, x, 0.16, z).castShadow = false; }
    } else tuft(g, 0.24 + r() * 0.2, shade(GRASS[season], i % 2 ? 0.86 : 1.02), x, z, r() * 3);
  }
}

/** 그룹 안의 도형·재료를 돌려준다 — 공유하는 재료·기본 도형은 남긴다 */
export function disposeTown(g: THREE.Object3D) {
  g.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose();
    if ((c as THREE.Sprite).isSprite) (c as THREE.Sprite).material.dispose();
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose();
    if (c.userData.own) { const own = m.material as THREE.MeshLambertMaterial; own.map?.dispose(); own.dispose(); }
  });
}

/** 넓은 풀밭의 얼룩 — 같은 무늬가 되풀이되어 보이지 않게 밝기를 흩는다 */
function patchy(g: THREE.PlaneGeometry): THREE.PlaneGeometry {
  const p = g.getAttribute('position');
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const k = Math.sin(x * 0.31 + Math.sin(y * 0.17) * 2) * 0.07 + Math.sin(y * 0.43 + Math.sin(x * 0.23) * 2.4) * 0.07 + Math.sin(x * 1.1 + y * 0.9) * 0.03;
    col.push(1 + k * 1.2, 1 + k * 0.7, 1 + k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
