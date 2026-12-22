import * as THREE from 'three';
import type { Expression } from '../engine';
import type { Stage } from '../types';
import { bake, markLive } from './bake';
import { UNIT_DOME, ball, cyl, keep, limb, mat, put, rbox, shade } from './kit';

/** 사람 — 둥근 머리와 몸, 그려 넣은 얼굴. 팔다리는 관절에서 돈다 */
const UNIFORM = [
  { shirt: '#d9a93f', pants: '#3c4a62', tie: '' },
  { shirt: '#33456b', pants: '#2b3348', tie: '#a83a38' },
  { shirt: '#33564a', pants: '#2e3737', tie: '#bf9440' },
];
const SKIN = '#f0c4a4';
const STAGE_SCALE = [0.95, 1.08, 1.18];
/** 자랄수록 몸에 비해 머리가 작아진다 */
const STAGE_HEAD = [1.06, 0.98, 0.92];

export interface PersonOpts { hair: string; style: number; stage: Stage; expr: Expression; shirt?: string; pants?: string; bag?: string; scale?: number; adult?: boolean }

export interface Person {
  g: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  body: THREE.Group;
  height: number;
  /** 비 오는 날 드는 우산 */
  umbrella: THREE.Object3D;
}

/* ── 얼굴 그림 ── */
const FACES = new Map<Expression, THREE.MeshLambertMaterial>();
function faceMaterial(expr: Expression): THREE.MeshLambertMaterial {
  let m = FACES.get(expr);
  if (m) return m;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const tired = expr === 'tired' || expr === 'sick';
  const line = (color: string, w: number, draw: () => void) => { x.strokeStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); draw(); x.stroke(); };
  for (const s of [-1, 1]) {
    const cx = 128 + s * 46, cy = 118;
    /* 볼 */
    const g = x.createRadialGradient(128 + s * 66, 164, 2, 128 + s * 66, 164, 30);
    g.addColorStop(0, 'rgba(232,112,100,0.42)');
    g.addColorStop(1, 'rgba(232,112,100,0)');
    x.fillStyle = g;
    x.fillRect(128 + s * 66 - 32, 132, 64, 64);
    /* 눈썹 */
    const sad = expr === 'sad' || expr === 'sick' ? 7 : 0;
    line('rgba(92,62,46,0.75)', 5, () => { x.moveTo(cx - 17, cy - 33 + (s < 0 ? sad : -sad)); x.quadraticCurveTo(cx, cy - 42, cx + 17, cy - 33 + (s < 0 ? -sad : sad)); });
    if (tired) {
      /* 반쯤 감긴 눈 */
      line('#3a2a26', 6, () => { x.moveTo(cx - 18, cy + 2); x.quadraticCurveTo(cx, cy + 13, cx + 18, cy + 2); });
      line('rgba(150,96,90,0.5)', 4, () => { x.moveTo(cx - 13, cy + 22); x.quadraticCurveTo(cx, cy + 28, cx + 13, cy + 22); });
      continue;
    }
    x.save();
    x.beginPath(); x.ellipse(cx, cy, 19, 21, 0, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#fdfbf8';
    x.fillRect(cx - 22, cy - 24, 44, 48);
    const iris = x.createRadialGradient(cx, cy + 5, 2, cx, cy + 1, 15);
    iris.addColorStop(0, '#6e4428');
    iris.addColorStop(1, '#2e1a12');
    x.fillStyle = iris;
    x.beginPath(); x.ellipse(cx, cy + 1, 16.5, 19, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#140c0a';
    x.beginPath(); x.arc(cx, cy + 1, 10, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ffffff';
    x.beginPath(); x.arc(cx + 6, cy - 7, 4.4, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(60,40,40,0.22)';
    x.fillRect(cx - 22, cy - 24, 44, 11);
    x.restore();
    line('#33221e', 5.5, () => { x.ellipse(cx, cy, 20, 21, 0, Math.PI * 1.08, Math.PI * 1.92); });
  }
  /* 코 그늘 */
  line('rgba(176,104,78,0.55)', 4, () => { x.moveTo(121, 156); x.quadraticCurveTo(128, 162, 135, 156); });
  /* 입 */
  if (expr === 'happy') {
    x.fillStyle = '#8e2f32';
    x.beginPath(); x.moveTo(104, 180); x.quadraticCurveTo(128, 187, 152, 180); x.quadraticCurveTo(146, 212, 128, 212); x.quadraticCurveTo(110, 212, 104, 180); x.fill();
    x.fillStyle = '#fbf6f0';
    x.beginPath(); x.moveTo(109, 182); x.quadraticCurveTo(128, 188, 147, 182); x.lineTo(144, 190); x.quadraticCurveTo(128, 195, 112, 190); x.fill();
    x.fillStyle = '#dd7a78';
    x.beginPath(); x.ellipse(128, 206, 10, 5, 0, 0, Math.PI * 2); x.fill();
  } else if (expr === 'sad') line('#a4504a', 6, () => { x.moveTo(112, 195); x.quadraticCurveTo(128, 183, 144, 195); });
  else if (expr === 'sick') line('#8f6a5a', 6, () => { x.moveTo(110, 190); x.quadraticCurveTo(119, 183, 128, 190); x.quadraticCurveTo(137, 197, 146, 190); });
  else line('#a4504a', 6, () => { x.moveTo(110, 186); x.quadraticCurveTo(128, tired ? 188 : 198, 146, 186); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  m = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  FACES.set(expr, m);
  return m;
}
/** 턱으로 갈수록 갸름한 머리 모양 */
function jaw<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = y < 0 ? 1 - 0.2 * y * y : 1;
    p.setXYZ(i, p.getX(i) * k, y * (y < 0 ? 1.06 : 1), p.getZ(i) * (y < 0 ? 1 - 0.08 * y * y : 1));
  }
  g.computeVertexNormals();
  return keep(g);
}
const HEAD = jaw(new THREE.SphereGeometry(1, 22, 14));
/** 얼굴이 그려지는 앞쪽 껍질(+z) */
const FACE = jaw(new THREE.SphereGeometry(1.012, 12, 10, Math.PI / 2 - 0.86, 1.72, Math.PI / 2 - 0.8, 1.6));

/* ── 머리카락 ── */
const HAIR = new Map<number, THREE.BufferGeometry>();
/** 정수리에서 내려오는 머리카락 껍질 — 방향마다 내려오는 길이가 다르다 */
function hairCap(style: number): THREE.BufferGeometry {
  let g = HAIR.get(style);
  if (g) return g;
  const W = 32, H = 8;
  const pos: number[] = [], idx: number[] = [];
  const ease = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let i = 0; i <= W; i++) {
    const a = (i / W) * Math.PI * 2; // 0 = 앞(+z)
    const off = Math.min(a, Math.PI * 2 - a);
    /* 앞머리는 이마에서 갈라지고, 옆은 귀까지, 뒤는 목덜미까지 */
    const bang = 0.95 + 0.09 * Math.sin(a * 9 + style) + (style === 0 ? 0.1 : 0.16) * Math.cos((a - 0.35) * 2);
    const end = bang + (style === 1 ? 0.95 : 0.62) * ease(0.72, 1.25, off) + (style === 1 ? 0.45 : 0.42) * ease(1.5, 2.3, off);
    for (let j = 0; j <= H + 1; j++) {
      const t = Math.min(1, j / H) * end;
      /* 끝에서 안으로 접어 두께를 만든다 */
      const rr = j > H ? 0.97 : 1.075 + 0.035 * Math.sin(t * 1.6) + 0.012 * Math.sin(a * 17 + j * 0.4);
      pos.push(Math.sin(a) * Math.sin(t) * rr, Math.cos(t) * rr * 1.02, Math.cos(a) * Math.sin(t) * rr);
      if (i < W && j <= H) { const p = i * (H + 2) + j, q = p + H + 2; idx.push(p, p + 1, q, q, p + 1, q + 1); }
    }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  HAIR.set(style, keep(g));
  return g;
}

/** 몸통 — 허리가 살짝 들어간 윤곽을 앞뒤로 눌렀다 */
const TORSO = keep(new THREE.LatheGeometry([[0, -0.01], [0.13, -0.01], [0.146, 0.02], [0.142, 0.09], [0.138, 0.16], [0.15, 0.26], [0.158, 0.33], [0.142, 0.385], [0.1, 0.415], [0.055, 0.43], [0, 0.435]].map(([a, b]) => new THREE.Vector2(a, b)), 16));

export function makePerson(o: PersonOpts): Person {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const u = UNIFORM[o.stage];
  const top = o.shirt ?? u.shirt;
  const low = o.pants ?? (o.shirt ? '#3f4a5e' : u.pants);
  const shirt = mat(top, 'cloth');
  const pants = mat(low, 'cloth');
  const skin = mat(SKIN);
  const hair = mat(o.hair, 'hair');
  const uniform = !o.shirt && !!u.tie;
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.074, 0.38, 0);
    limb(leg, pants, [0, 0, 0], [0, -0.28, 0], 0.074, 0.056);
    /* 신발 — 흰 밑창 */
    ball(leg, 0.07, mat(uniform ? '#2a2422' : '#e4e2dc'), 0, -0.325, 0.035).scale.set(0.12, 0.1, 0.21);
    rbox(leg, 0.1, 0.026, 0.19, mat(uniform ? '#4a403a' : '#f6f5f1'), 0, -0.38, 0.035, true, 0.012);
    body.add(leg);
    legs.push(leg);
    const arm = new THREE.Group();
    arm.position.set(s * 0.152, 0.722, 0);
    limb(arm, shirt, [0, 0, 0], [s * 0.045, -0.225, 0], 0.05, 0.038);
    limb(arm, uniform ? mat('#eeeeea') : skin, [s * 0.045, -0.215, 0], [s * 0.05, -0.26, 0], 0.036, 0.032);
    ball(arm, 0.045, skin, s * 0.052, -0.305, 0.004).scale.set(0.072, 0.1, 0.086);
    ball(arm, 0.02, skin, s * 0.022, -0.292, 0.034).scale.set(0.03, 0.055, 0.035);
    body.add(arm);
    arms.push(arm);
  }
  put(body, TORSO, shirt, 1, 1, 0.74, 0, 0.35, 0);
  ball(body, 0.12, pants, 0, 0.355, 0).scale.set(0.26, 0.13, 0.18);
  cyl(body, 0.05, 0.09, skin, 0, 0.745, -0.005);
  if (uniform) {
    /* 재킷 깃 사이로 셔츠와 넥타이 */
    const v = rbox(body, 0.09, 0.15, 0.03, mat('#f1f1ed'), 0, 0.605, 0.096, false, 0.012); v.rotation.x = -0.12;
    const tie = rbox(body, 0.032, 0.16, 0.026, mat(u.tie, 'cloth'), 0, 0.585, 0.107, false, 0.01); tie.rotation.x = -0.09;
    for (const s of [-1, 1]) {
      const lapel = rbox(body, 0.045, 0.19, 0.022, mat(shade(top, 1.18), 'cloth'), s * 0.055, 0.565, 0.103, false, 0.01);
      lapel.rotation.set(-0.1, 0, s * -0.26);
      const c = rbox(body, 0.062, 0.032, 0.03, mat('#f7f7f4'), s * 0.034, 0.747, 0.068, false, 0.01); c.rotation.set(-0.5, 0, s * -0.5);
    }
    for (const y of [0.5, 0.44]) ball(body, 0.01, mat('#c9b070'), 0.012, y, 0.112);
  } else {
    /* 티셔츠 — 목둘레 */
    cyl(body, 0.064, 0.022, mat(shade(top, 0.8), 'cloth'), 0, 0.762, -0.002);
  }
  if (o.bag) {
    const bag = mat(o.bag, 'cloth'), strap = mat(shade(o.bag, 0.75), 'cloth');
    rbox(body, 0.27, 0.33, 0.14, bag, 0, 0.4, -0.17, true, 0.06);
    rbox(body, 0.2, 0.14, 0.06, strap, 0, 0.42, -0.235, false, 0.025);
    ball(body, 0.012, mat('#d8c27a'), 0, 0.565, -0.265);
    for (const s of [-1, 1]) { const b = rbox(body, 0.036, 0.29, 0.018, strap, s * 0.098, 0.47, 0.098, false, 0.008); b.rotation.set(-0.06, 0, s * 0.06); }
  }
  /* 머리 */
  const big = o.adult ? 0.8 : STAGE_HEAD[o.stage];
  const head = new THREE.Group();
  head.position.set(0, 0.785, 0);
  head.scale.setScalar(big);
  body.add(head);
  const skull = new THREE.Group();
  skull.position.y = 0.2;
  skull.scale.set(0.196, 0.212, 0.196);
  head.add(skull);
  put(skull, HEAD, skin, 1, 1, 1, 0, 0, 0).receiveShadow = false; // 앞머리 그늘이 얼굴을 덮지 않게
  for (const s of [-1, 1]) ball(skull, 0.2, skin, s * 0.99, -0.1, -0.02).scale.set(0.2, 0.42, 0.3);
  ball(skull, 0.1, skin, 0, -0.2, 1.0).scale.set(0.17, 0.15, 0.16);
  put(skull, hairCap(o.style), hair, 1, 1, 1, 0, 0, 0);
  if (o.style === 1) {
    /* 어깨 아래까지 내려오는 긴 머리 */
    ball(skull, 1, hair, 0, -0.95, -0.55, true).scale.set(1.9, 2.5, 0.95);
    for (const s of [-1, 1]) ball(skull, 0.4, hair, s * 0.95, -0.85, 0.02).scale.set(0.42, 1.7, 0.62);
  } else if (o.style === 2) {
    /* 높이 묶은 머리 */
    ball(skull, 0.24, mat('#c94a5e', 'cloth'), 0, 0.42, -1.05).scale.set(0.5, 0.34, 0.5);
    ball(skull, 0.5, hair, 0, 0.1, -1.42, true).scale.set(0.72, 1.0, 0.72);
    ball(skull, 0.4, hair, 0, -0.5, -1.5, true).scale.set(0.52, 1.25, 0.5);
  }
  if (typeof document !== 'undefined') {
    const f = put(skull, FACE, faceMaterial(o.expr), 1, 1, 1, 0, 0, 0, false);
    f.renderOrder = 1;
    f.receiveShadow = false;
  }
  if (o.expr === 'sick') rbox(head, 0.19, 0.055, 0.02, mat('#a9cbd8'), 0, 0.265, 0.178, false).rotation.x = -0.3;

  const umbrella = new THREE.Group();
  cyl(umbrella, 0.014, 1.0, mat('#4c4f56'), 0.27, 0.45, 0.1, true);
  put(umbrella, UNIT_DOME, mat(o.shirt ?? '#c9973a', 'cloth'), 1.15, 0.32, 1.15, 0.12, 1.5, 0);
  umbrella.visible = false;
  bake(umbrella);
  body.add(markLive(umbrella));
  /* 팔다리만 따로 움직이고 나머지는 한 덩어리 */
  for (const l of [...legs, ...arms]) markLive(bake(l));
  bake(body);
  const k = o.scale ?? STAGE_SCALE[o.stage];
  g.scale.setScalar(k);
  return { g, legs, arms, body, umbrella, height: 1.22 * k };
}
