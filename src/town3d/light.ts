import * as THREE from 'three';
import type { Sky } from '../render';

/** 가운데가 밝고 가장자리로 갈수록 사라지는 동그라미 */
let glow: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glow = new THREE.CanvasTexture(c);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}

/** 시각마다의 빛 — 밤에도 얼굴과 건물 색을 알아볼 수 있는 밝기를 지킨다 */
export interface Mood {
  hemi: [sky: string, ground: string, power: number];
  sun: [color: string, power: number];
  from: [x: number, y: number, z: number];
  fog: string;
  /** 창문·전구·화면의 밝기 */
  window: number; bulb: number; screen: number;
  /** 가로등 불빛 웅덩이의 진하기(0 = 끔) */
  pool: number;
  /** 아이 곁을 비추는 등불 */
  lantern: number;
}

export const MOODS: Record<Sky, Mood> = {
  day: { hemi: ['#e6f2ff', '#8a9a70', 1.7], sun: ['#fff4dc', 2.7], from: [16, 22, 12], fog: '#cfe4f0', window: 0, bulb: 0.15, screen: 0.6, pool: 0, lantern: 0 },
  dusk: { hemi: ['#ffd9cc', '#7a6a80', 1.6], sun: ['#ffb27a', 2.1], from: [-20, 15, 13], fog: '#d8a49a', window: 0.55, bulb: 1.2, screen: 0.9, pool: 0.35, lantern: 1.5 },
  night: { hemi: ['#9fb2f0', '#4a5078', 1.55], sun: ['#b4c6ff', 0.95], from: [14, 24, 12], fog: '#2a3560', window: 1.0, bulb: 1.8, screen: 1.2, pool: 0.8, lantern: 7 },
};

/** 비 오는 날 — 해가 약해지고 뿌옇다 */
export function rainy(m: Mood): Mood {
  return { ...m, sun: ['#d4dcea', m.sun[1] * 0.45], hemi: [m.hemi[0], m.hemi[1], m.hemi[2] * 1.05], fog: m.lantern > 5 ? '#2c3450' : '#a8b4c0', window: Math.max(0.35, m.window) };
}
