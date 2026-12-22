import * as THREE from 'three';

/**
 * 표면 — 벽돌·기와·아스팔트 같은 무늬와 요철.
 * 무늬마다 한 장씩 그려 배열 텍스처 하나에 담는다. 구운 메시가 재료 하나로 모든 무늬를 쓴다.
 * RGB 는 바탕색에 곱하는 값(128 = 그대로), A 는 높이(빛을 받는 요철)다.
 */
export type Surf = 'none' | 'plaster' | 'brick' | 'asphalt' | 'tile' | 'wood' | 'paver' | 'stone' | 'turf' | 'cloth' | 'siding' | 'hair';
const ORDER: Surf[] = ['none', 'plaster', 'brick', 'asphalt', 'tile', 'wood', 'paver', 'stone', 'turf', 'cloth', 'siding', 'hair'];
/** 무늬 한 장이 덮는 길이(칸) */
const SPAN: Record<Surf, number> = { none: 1, plaster: 2.4, brick: 1.3, asphalt: 2.2, tile: 1.2, wood: 0.9, paver: 1.5, stone: 1.9, turf: 1.6, cloth: 0.35, siding: 1.3, hair: 0.4 };
export const surfId = (s: Surf) => ORDER.indexOf(s);
export const surfSpan = (id: number) => SPAN[ORDER[id]];

const N = 256;
function noise(seed: number) {
  let t = seed;
  return () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
}

/** 이어 붙여도 표가 나지 않는 부드러운 얼룩 — 0..1 */
function clouds(cells: number, seed: number): (x: number, y: number) => number {
  const r = noise(seed);
  const g = Array.from({ length: cells * cells }, r);
  const s = (k: number) => k * k * (3 - 2 * k);
  return (x, y) => {
    const u = (x / N) * cells, v = (y / N) * cells;
    const i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j);
    const q = (m: number, n: number) => g[((n + cells) % cells) * cells + ((m + cells) % cells)];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
}

type Texel = [tone: number, height: number, warm?: number];
/** 줄눈 — 칸 가장자리에서 0, 안쪽에서 1 */
const joint = (k: number, w: number) => Math.min(1, Math.min(k, 1 - k) / w);

function painter(s: Surf): (x: number, y: number) => Texel {
  const r = noise(ORDER.indexOf(s) * 977 + 11);
  const big = clouds(4, 31), mid = clouds(16, 57), fine = clouds(64, 83);
  const cell = Array.from({ length: 1024 }, r);
  if (s === 'plaster') return (x, y) => [0.94 + big(x, y) * 0.08 + (r() - 0.5) * 0.05, 0.5 + fine(x, y) * 0.16];
  if (s === 'brick') return (x, y) => {
    const row = Math.floor(y / 21.34), v = (y / 21.34) % 1;
    const xx = (x / 51.2 + (row % 2) * 0.5) % 5, col = Math.floor(xx);
    const j = Math.min(joint(xx % 1, 0.05), joint(v, 0.13));
    if (j < 0.7) return [1.16 + fine(x, y) * 0.06, 0.2, -0.03];
    const c = cell[row * 7 + col];
    return [0.8 + c * 0.3 + (fine(x, y) - 0.5) * 0.14, 0.7 + fine(x, y) * 0.12, 0.02 + c * 0.05];
  };
  if (s === 'asphalt') return (x, y) => { const k = r(); return [0.86 + big(x, y) * 0.2 + (k > 0.93 ? 0.28 : k < 0.12 ? -0.2 : (k - 0.5) * 0.12), 0.4 + k * 0.3]; };
  if (s === 'tile') return (x, y) => {
    /* 물결 기와 — 한 줄이 아랫줄을 덮는다 */
    const v = (y / 51.2) % 1, row = Math.floor(y / 51.2), u = (x / 42.67) % 1, col = Math.floor(x / 42.67);
    const wave = Math.sin(u * Math.PI);
    const lip = v < 0.12 ? 0.55 : 1;
    return [(0.72 + wave * 0.38) * lip + (cell[row * 6 + col] - 0.5) * 0.16, wave * 0.75 + v * 0.2, (cell[row * 11 + col] - 0.5) * 0.06];
  };
  if (s === 'wood') return (x, y) => {
    const p = Math.floor(x / 64), u = (x / 64) % 1;
    const grain = Math.sin((x * 0.9 + mid(x, y * 0.25) * 34 + p * 40)) * 0.06;
    return [(joint(u, 0.04) < 0.6 ? 0.55 : 0.92 + cell[p] * 0.18) + grain, joint(u, 0.05) * 0.6 + grain];
  };
  if (s === 'paver') return (x, y) => {
    const row = Math.floor(y / 42.67), xx = (x / 85.33 + (row % 2) * 0.5) % 3, col = Math.floor(xx);
    const j = Math.min(joint(xx % 1, 0.035), joint((y / 42.67) % 1, 0.07));
    if (j < 0.65) return [0.74, 0.25];
    return [0.92 + cell[row * 3 + col] * 0.17 + (r() - 0.5) * 0.08, 0.65 + fine(x, y) * 0.08, (cell[row * 5 + col] - 0.5) * 0.05];
  };
  if (s === 'stone') return (x, y) => {
    const row = Math.floor(y / 64), xx = (x / 128 + (row % 2) * 0.5) % 2, col = Math.floor(xx);
    const j = Math.min(joint(xx % 1, 0.02), joint((y / 64) % 1, 0.04));
    return j < 0.7 ? [0.8, 0.3] : [0.94 + cell[row * 2 + col] * 0.1 + (mid(x, y) - 0.5) * 0.1, 0.6 + fine(x, y) * 0.08];
  };
  if (s === 'turf') return (x, y) => { const b = fine(x * 2, y * 0.6), k = r(); return [0.74 + b * 0.32 + big(x, y) * 0.16 + (k - 0.5) * 0.22, b * 0.6 + k * 0.3, (big(y, x) - 0.5) * 0.12]; };
  if (s === 'cloth') return (x, y) => [0.95 + (Math.sin(x * 0.8) * Math.sin(y * 0.8)) * 0.05 + mid(x, y) * 0.05, 0.5];
  if (s === 'siding') return (x, y) => { const v = (y / 32) % 1; return [(v > 0.9 ? 0.72 : 0.94 + v * 0.06) + (mid(x * 0.3, y) - 0.5) * 0.05, 1 - v * 0.8]; };
  if (s === 'hair') return (x, y) => { const k = fine(x * 1.5, y * 0.12); return [0.72 + k * 0.6, k]; };
  return () => [1, 0.5];
}

function makeDetail(): THREE.DataArrayTexture {
  const data = new Uint8Array(N * N * 4 * ORDER.length).fill(128);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const draw = (l: number) => {
    const p = painter(ORDER[l]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [tone, height, warm = 0] = p(x, y);
      const i = (l * N * N + y * N + x) * 4;
      data[i] = byte((tone + warm) * 128);
      data[i + 1] = byte(tone * 128);
      data[i + 2] = byte((tone - warm) * 128);
      data[i + 3] = byte(height * 255);
    }
  };
  const t = new THREE.DataArrayTexture(data, N, N, ORDER.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  /* 화면이 멈추지 않게 한 번에 한 장씩 그리고, 다 되면 올린다 */
  const next = (l: number) => {
    if (l === ORDER.length) { t.needsUpdate = true; return; }
    draw(l);
    setTimeout(() => next(l + 1), 0);
  };
  setTimeout(() => next(1), 0);
  return t;
}

const DETAIL: { value: THREE.DataArrayTexture | null } = { value: null };

/** 구운 재료에 표면 무늬를 입힌다 — 꼭짓점의 surf(u, v, 무늬 번호)를 읽는다 */
export function withDetail<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (sh) => {
    DETAIL.value ??= makeDetail();
    sh.uniforms.detailMap = DETAIL;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 surf;\nvarying vec2 vSurf;\nflat varying float vLayer;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf.xy;\nvLayer = surf.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2DArray detailMap;\nvarying vec2 vSurf;\nflat varying float vLayer;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 detail = texture(detailMap, vec3(vSurf, floor(vLayer + 0.5)));
        diffuseColor.rgb *= detail.rgb * 1.992;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          float hx = clamp(dFdx(detail.a) * 0.035, -0.02, 0.02), hy = clamp(dFdy(detail.a) * 0.035, -0.02, 0.02);
          vec3 slope = sign(det) * (hx * r1 + hy * r2);
          normal = normalize(max(abs(det), 1e-9) * normal - slope);
        }`);
  };
  m.customProgramCacheKey = () => 'detail';
  return m;
}

/** 유리창 — 커튼과 방 안 어둠. 밤에는 이 무늬대로 불이 켜진다 */
export function windowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#9db6c6');
  g.addColorStop(0.55, '#5f7686');
  g.addColorStop(1, '#4a5c68');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  for (const [a, w] of [[0, 30], [98, 30]]) for (let i = 0; i < w; i += 5) {
    x.fillStyle = i % 10 ? '#e6dfd0' : '#cfc6b4';
    x.fillRect(a + i, 0, 5, 128 - Math.abs(i - w / 2) * 0.3);
  }
  x.fillStyle = 'rgba(255,255,255,0.16)';
  x.beginPath(); x.moveTo(44, 0); x.lineTo(74, 0); x.lineTo(34, 128); x.lineTo(4, 128); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 풀밭 — 가는 풀잎을 겹쳐 그린다 */
export function grassTexture(base: string, repeat: number): THREE.Texture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d')!;
  x.fillStyle = base;
  x.fillRect(0, 0, S, S);
  const r = noise(5);
  const col = new THREE.Color(base), hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  x.lineWidth = 1.4;
  for (let i = 0; i < 9000; i++) {
    const px = r() * S, py = r() * S, a = -Math.PI / 2 + (r() - 0.5) * 1.6, len = 5 + r() * 9;
    x.strokeStyle = `hsla(${(hsl.h * 360 + (r() - 0.5) * 16).toFixed(0)},${(hsl.s * 100 * (0.8 + r() * 0.35)).toFixed(0)}%,${(hsl.l * 100 * (0.72 + r() * 0.5)).toFixed(0)}%,0.55)`;
    /* 가장자리를 넘는 풀잎은 반대쪽에도 그려 이음매를 없앤다 */
    for (const ox of px > S - 16 ? [0, -S] : px < 16 ? [0, S] : [0]) for (const oy of py < 16 ? [0, S] : [0]) {
      x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.cos(a) * len, py + oy + Math.sin(a) * len); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

/** 유리·차체·물에 비치는 하늘 — 위는 하늘, 가운데는 구름, 아래는 땅 */
export function reflection(top: string, bottom: string, ground: string, glow: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, top);
  g.addColorStop(0.47, bottom);
  g.addColorStop(0.53, ground);
  g.addColorStop(1, ground);
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  const r = noise(77);
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(255,255,255,${(0.35 * glow).toFixed(2)})`;
    x.beginPath(); x.ellipse(r() * 256, 18 + r() * 38, 10 + r() * 22, 3 + r() * 6, 0, 0, Math.PI * 2); x.fill();
  }
  /* 지평선의 건물 그림자 */
  x.fillStyle = 'rgba(60,64,72,0.55)';
  for (let i = 0; i < 24; i++) { const h = 4 + r() * 11; x.fillRect(i * 11, 64 - h, 9, h + 3); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
