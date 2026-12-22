import * as THREE from 'three';
import { glowTexture } from './light';

/** 하늘에서 내리거나 떠다니는 것 — 비·눈·꽃잎·낙엽·반딧불 */
export type WeatherKind = 'rain' | 'snow' | 'petal' | 'leaf' | 'firefly' | 'none';

export interface Weather { obj: THREE.Object3D; update: (t: number, dt: number) => void; dispose: () => void }

const W = 40;
const D = 46;
const spread = (n: number) => (Math.random() - 0.5) * n;

function rain(): Weather {
  /* 6칸 높이의 비 묶음을 세 겹 쌓는다 — 6칸 내려가면 처음과 똑같아 끊김이 없다 */
  const H = 6;
  const n = 240;
  const geo = new THREE.BoxGeometry(0.03, 0.5, 0.03);
  const mat = new THREE.MeshBasicMaterial({ color: '#c4d8ff', transparent: true, opacity: 0.55 });
  const m = new THREE.InstancedMesh(geo, mat, n * 3);
  const d = new THREE.Object3D();
  d.rotation.z = 0.12;
  for (let i = 0; i < n; i++) {
    const x = spread(W), y = Math.random() * H, z = spread(D);
    for (let k = 0; k < 3; k++) { d.position.set(x, y + k * H, z); d.updateMatrix(); m.setMatrixAt(i * 3 + k, d.matrix); }
  }
  m.frustumCulled = false;
  return { obj: m, update: (t) => { m.position.y = -((t * 14) % H); }, dispose: () => { geo.dispose(); mat.dispose(); m.dispose(); } };
}

function snow(): Weather {
  const n = 700;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = spread(W); pos[i * 3 + 1] = Math.random() * 16; pos[i * 3 + 2] = spread(D); }
  const geo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(pos, 3);
  geo.setAttribute('position', at);
  const mat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.24, map: glowTexture(), transparent: true, depthWrite: false });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return {
    obj: p,
    update: (t, dt) => {
      for (let i = 0; i < n; i++) {
        pos[i * 3 + 1] -= dt * 1.1;
        if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] += 16;
        pos[i * 3] += Math.sin(t + i) * dt * 0.2;
      }
      at.needsUpdate = true;
    },
    dispose: () => { geo.dispose(); mat.dispose(); },
  };
}

/** 끝이 뾰족하고 가운데가 살짝 접힌 잎(꽃잎은 둥글게) */
function leafShape(size: number, round: boolean): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = size * (round ? 0.42 : 0.3), h = size * 0.55;
  s.moveTo(0, -h);
  s.bezierCurveTo(w * 1.3, -h * 0.4, w * 1.2, h * 0.5, 0, h);
  s.bezierCurveTo(-w * 1.2, h * 0.5, -w * 1.3, -h * 0.4, 0, -h);
  const g = new THREE.ShapeGeometry(s, 4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.5);
  g.computeVertexNormals();
  return g;
}

function falling(colors: string[], n: number, size: number, round: boolean): Weather {
  const geo = leafShape(size, round);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const m = new THREE.InstancedMesh(geo, mat, n);
  const bits = Array.from({ length: n }, () => ({ x: spread(W), y: Math.random() * 5, z: spread(D), a: Math.random() * 6, v: 0.5 + Math.random() * 0.5 }));
  bits.forEach((_, i) => m.setColorAt(i, new THREE.Color(colors[i % colors.length])));
  m.frustumCulled = false;
  const d = new THREE.Object3D();
  return {
    obj: m,
    update: (t, dt) => {
      bits.forEach((b, i) => {
        b.y -= b.v * dt;
        b.x += (0.35 + Math.sin(t * 0.9 + b.a) * 0.5) * dt;
        if (b.y < 0.08) b.y += 5;
        if (b.x > W / 2) b.x -= W;
        d.position.set(b.x, b.y, b.z);
        d.rotation.set(t * b.v * 1.6 + b.a, b.a, t * 0.8 + b.a);
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    },
    dispose: () => { geo.dispose(); mat.dispose(); m.dispose(); },
  };
}

function firefly(): Weather {
  const n = 70;
  const home = Array.from({ length: n }, () => ({ x: spread(W), y: 0.4 + Math.random() * 1.6, z: spread(D), a: Math.random() * 6 }));
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.42, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return {
    obj: p,
    update: (t) => {
      home.forEach((h, i) => {
        pos[i * 3] = h.x + Math.sin(t * 0.5 + h.a) * 0.9;
        pos[i * 3 + 1] = h.y + Math.sin(t * 0.9 + h.a * 2) * 0.35;
        pos[i * 3 + 2] = h.z + Math.cos(t * 0.4 + h.a) * 0.9;
        const k = Math.max(0, Math.sin(t * 1.6 + h.a * 3));
        col[i * 3] = 0.85 * k; col[i * 3 + 1] = 1 * k; col[i * 3 + 2] = 0.3 * k;
      });
      geo.getAttribute('position').needsUpdate = true;
      geo.getAttribute('color').needsUpdate = true;
    },
    dispose: () => { geo.dispose(); mat.dispose(); },
  };
}

export function makeWeather(kind: WeatherKind): Weather | null {
  switch (kind) {
    case 'rain': return rain();
    case 'snow': return snow();
    case 'petal': return falling(['#ffd0de', '#ffe4ec', '#f7b6ca'], 110, 0.13, true);
    case 'leaf': return falling(['#b8783e', '#a3553a', '#c49c4c'], 80, 0.17, false);
    case 'firefly': return firefly();
    default: return null;
  }
}
