import * as THREE from 'three';
import { bake, markLive } from './bake';
import { SCREEN, ball, box, cone, cyl, mat, type Person } from './build';

/**
 * 활동 연기 — 장소 앞에서 고른 활동에 맞는 소품을 놓고 아이가 그 일을 한다.
 * 비슷한 활동은 같은 몸짓을 함께 쓴다.
 */
export type Pose =
  | 'sleep' | 'game' | 'read' | 'write' | 'code' | 'cook' | 'sweep' | 'speak' | 'guitar' | 'piano'
  | 'soccer' | 'rope' | 'racket' | 'lift' | 'play' | 'paint' | 'lab' | 'build' | 'care' | 'carry' | 'film' | 'stroll';

const POSES: Record<Pose, string[]> = {
  sleep: ['rest'],
  game: ['game'],
  read: ['novel', 'science', 'bookclub', 'korean', 'english', 'hanja'],
  write: ['class', 'homework', 'study', 'diary', 'cram', 'report', 'olympiad', 'libstudy', 'math', 'assist', 'counsel'],
  code: ['codeclub', 'coding', 'blog', 'channel', 'design', 'project', 'startclub', 'startupcamp', 'intern'],
  cook: ['snack', 'cook', 'family', 'cafe'],
  sweep: ['chores', 'volunteer'],
  speak: ['speech', 'recital', 'debate', 'engspeech', 'interview', 'mentoring', 'tutor', 'podcast', 'broadcast'],
  guitar: ['band', 'busking'],
  piano: ['piano'],
  soccer: ['soccer'],
  rope: ['run', 'sportsday'],
  racket: ['dodge'],
  lift: ['workout'],
  play: ['play', 'parkplay'],
  paint: ['doodle', 'artclass', 'sketch'],
  lab: ['lab', 'scifair', 'sciclub', 'jobexp'],
  build: ['robot', 'circuit', 'wood', 'invent', 'repair'],
  care: ['nursing', 'medcamp'],
  carry: ['errand', 'watch', 'flea', 'mentor'],
  film: ['video'],
  stroll: ['walk'],
};
const BY_ACT = new Map(Object.entries(POSES).flatMap(([pose, ids]) => ids.map((id) => [id, pose as Pose] as const)));
export const poseOf = (act: string): Pose | undefined => BY_ACT.get(act);

/* ── 떠오르는 그림 조각 ── */
type Bit = 'note' | 'zzz' | 'code' | 'talk' | 'bubble' | 'steam' | 'heart';
const TEX = new Map<Bit, THREE.Texture>();
function bitTexture(kind: Bit): THREE.Texture {
  let t = TEX.get(kind);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.lineWidth = 7;
  x.lineCap = x.lineJoin = 'round';
  const path = (color: string, pts: number[][]) => { x.strokeStyle = color; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
  const dot = (color: string, a: number, b: number, r: number) => { x.fillStyle = color; x.beginPath(); x.arc(a, b, r, 0, Math.PI * 2); x.fill(); };
  if (kind === 'note') { path('#7a4ae0', [[24, 48], [24, 14], [48, 10], [48, 42]]); dot('#7a4ae0', 17, 49, 9); dot('#7a4ae0', 41, 43, 9); }
  else if (kind === 'zzz') path('#5b7be0', [[16, 14], [48, 14], [16, 50], [48, 50]]);
  else if (kind === 'code') { path('#1fa87a', [[22, 18], [8, 32], [22, 46]]); path('#1fa87a', [[42, 18], [56, 32], [42, 46]]); path('#1fa87a', [[36, 14], [28, 50]]); }
  else if (kind === 'talk') { dot('#ffffff', 32, 28, 22); x.beginPath(); x.moveTo(18, 40); x.lineTo(14, 60); x.lineTo(34, 48); x.fill(); for (const a of [22, 32, 42]) dot('#5a5470', a, 28, 3.6); }
  else if (kind === 'bubble') { x.lineWidth = 5; x.strokeStyle = '#7fd8c0'; x.beginPath(); x.arc(32, 32, 20, 0, Math.PI * 2); x.stroke(); dot('rgba(200,255,240,0.6)', 32, 32, 18); dot('#ffffff', 25, 24, 5); }
  else if (kind === 'heart') { x.fillStyle = '#ff6b8a'; x.beginPath(); x.moveTo(32, 54); x.bezierCurveTo(4, 34, 10, 8, 32, 22); x.bezierCurveTo(54, 8, 60, 34, 32, 54); x.fill(); }
  else for (const [a, b, r] of [[22, 38, 13], [36, 30, 17], [48, 40, 11]]) dot('rgba(255,255,255,0.8)', a, b, r);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.set(kind, t);
  return t;
}
type Tick = (t: number) => void;
/** at 자리에서 n 개가 차례로 떠오른다 */
function rise(g: THREE.Object3D, kind: Bit, n: number, at: [number, number, number], size = 0.26, up = 0.75): Tick {
  const sps = Array.from({ length: n }, () => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: bitTexture(kind), transparent: true, depthWrite: false }));
    g.add(markLive(sp));
    return sp;
  });
  return (t) => sps.forEach((sp, i) => {
    const k = (t * 0.45 + i / n) % 1;
    sp.position.set(at[0] + Math.sin(k * 5 + i * 2) * 0.12 + k * 0.15 * (i % 2 ? 1 : -1), at[1] + k * up, at[2]);
    sp.scale.setScalar(size * (0.6 + k * 0.5));
    sp.material.opacity = Math.min(1, k * 6) * Math.min(1, (1 - k) * 3);
  });
}

/* ── 강아지 ── */
export interface Dog { g: THREE.Group; trot: (t: number, going: boolean) => void }
export function makeDog(color = '#d8a060'): Dog {
  const g = new THREE.Group();
  const fur = mat(color);
  box(g, 0.17, 0.17, 0.36, fur, 0, 0.16, 0);
  box(g, 0.18, 0.18, 0.18, fur, 0, 0.27, 0.23);
  box(g, 0.1, 0.08, 0.1, mat('#fff4e4'), 0, 0.28, 0.35, false);
  box(g, 0.05, 0.04, 0.03, mat('#2a2230'), 0, 0.33, 0.4, false);
  for (const s of [-1, 1]) {
    box(g, 0.05, 0.12, 0.08, mat('#8a5a30'), s * 0.1, 0.33, 0.2, false);
    box(g, 0.03, 0.03, 0.02, mat('#2a2230'), s * 0.05, 0.38, 0.32, false);
  }
  box(g, 0.19, 0.04, 0.1, mat('#e0483c'), 0, 0.27, 0.13, false);
  const legs = [[-0.06, 0.13], [0.06, -0.13], [0.06, 0.13], [-0.06, -0.13]].map(([x, z]) => {
    const l = new THREE.Group();
    l.position.set(x, 0.17, z);
    box(l, 0.05, 0.17, 0.05, fur, 0, -0.17, 0);
    g.add(markLive(bake(l)));
    return l;
  });
  const tail = new THREE.Group();
  tail.position.set(0, 0.3, -0.18);
  box(tail, 0.05, 0.2, 0.05, fur, 0, 0, 0);
  g.add(markLive(bake(tail)));
  bake(g);
  return {
    g,
    trot: (t, going) => {
      legs.forEach((l, i) => { l.rotation.x = going ? Math.sin(t * 11) * (i < 2 ? 0.6 : -0.6) : 0; });
      tail.rotation.set(-0.5, 0, Math.sin(t * 13) * 0.5);
    },
  };
}

/* ── 몸짓 ── */
/** 두 손을 앞으로 — bend 만큼 들고 안쪽으로 모은다 */
const reach = (p: Person, l: number, r = l, inward = 0.35) => {
  p.arms[0].rotation.set(-l, 0, inward);
  p.arms[1].rotation.set(-r, 0, -inward);
};
const live = (g: THREE.Object3D, make: (o: THREE.Group) => void) => {
  const o = new THREE.Group();
  make(o);
  g.add(markLive(bake(o)));
  return o;
};
function desk(g: THREE.Object3D, color = '#c89058', w = 1.0) {
  box(g, w, 0.05, 0.42, mat(color), 0, 0.42, 0.44);
  for (const x of [-1, 1]) for (const z of [0.28, 0.6]) box(g, 0.05, 0.42, 0.05, mat('#8a6238'), x * (w / 2 - 0.05), 0, z);
}
function mic(g: THREE.Object3D) {
  cyl(g, 0.16, 0.03, mat('#3a3e48'), 0, 0, 0.42, true);
  cyl(g, 0.018, 0.72, mat('#6a7080'), 0, 0, 0.42, true);
  ball(g, 0.055, mat('#2a2e38'), 0, 0.75, 0.4);
}

type Make = (g: THREE.Group) => (p: Person, t: number) => void;
const MAKE: Record<Pose, Make> = {
  sleep(g) {
    box(g, 1.75, 0.1, 0.72, mat('#7aa4f4'), 0, 0.02, 0);
    box(g, 0.42, 0.12, 0.5, mat('#ffffff'), -0.62, 0.12, 0);
    const quilt = live(g, (o) => { box(o, 0.95, 0.46, 0.66, mat('#ffd36a'), 0.32, 0.12, 0); box(o, 0.12, 0.47, 0.67, mat('#ffffff'), -0.12, 0.12, 0); });
    const z = rise(g, 'zzz', 3, [-0.7, 0.75, 0.1], 0.3, 0.9);
    return (p, t) => {
      p.body.rotation.z = Math.PI / 2;
      p.body.position.set(0.42, 0.36, 0);
      quilt.scale.y = 1 + Math.sin(t * 1.8) * 0.05;
      z(t);
    };
  },
  game(g) {
    const pad = live(g, (o) => {
      box(o, 0.4, 0.2, 0.05, mat('#e0505a'), 0, 0, 0);
      box(o, 0.22, 0.15, 0.06, SCREEN, 0, 0.025, 0, false);
    });
    pad.position.set(0, 0.52, 0.42);
    return (p, t) => {
      const j = Math.sin(t * 9) * 0.05;
      reach(p, 1.05 + j, 1.05 - j, 0.3);
      pad.rotation.set(-0.5, 0, Math.sin(t * 2.4) * 0.25);
      p.body.rotation.z = Math.sin(t * 2.4) * 0.08;
    };
  },
  read(g) {
    const book = live(g, (o) => {
      for (const s of [-1, 1]) {
        box(o, 0.25, 0.03, 0.34, mat('#3a6ac0'), s * 0.125, 0, 0).rotation.z = s * 0.18;
        box(o, 0.23, 0.03, 0.31, mat('#fffaf0'), s * 0.12, 0.03, 0).rotation.z = s * 0.18;
      }
    });
    const page = live(book, (o) => box(o, 0.22, 0.012, 0.3, mat('#ffffff'), 0.11, 0, 0, false));
    page.position.y = 0.05;
    book.position.set(0, 0.5, 0.38);
    book.rotation.x = 0.55;
    return (p, t) => {
      reach(p, 1.0, 1.0, 0.28);
      const k = Math.min(1, ((t * 0.5) % 1) * 3);
      page.rotation.z = 0.2 + k * (Math.PI - 0.4);
      p.body.rotation.x = 0.06;
    };
  },
  write(g) {
    desk(g);
    box(g, 0.34, 0.015, 0.26, mat('#ffffff'), 0.04, 0.47, 0.44, false);
    for (let i = 0; i < 3; i++) box(g, 0.24, 0.004, 0.02, mat('#9ab0d0'), 0.04, 0.486, 0.37 + i * 0.07, false);
    ['#e0505a', '#4a8ae8', '#f0b43c'].forEach((c, i) => box(g, 0.26, 0.06, 0.2, mat(c), -0.34, 0.47 + i * 0.06, 0.44));
    const pencil = live(g, (o) => { cyl(o, 0.018, 0.2, mat('#f2b030'), 0, 0.04, 0, true); cone(o, 0.018, 0.05, mat('#4a3020'), 0, 0.02, 0).rotation.x = Math.PI; });
    return (p, t) => {
      const w = Math.sin(t * 7);
      reach(p, 0.8, 1.05 + Math.sin(t * 13) * 0.05, 0.2);
      p.arms[1].rotation.z = -0.3 - w * 0.1;
      pencil.position.set(0.1 + w * 0.07, 0.48, 0.42);
      pencil.rotation.set(0.3, 0, -0.4);
      p.body.rotation.x = 0.1;
    };
  },
  code(g) {
    desk(g, '#d8d4cc');
    const lap = new THREE.Group();
    lap.position.set(0, 0.47, 0.42);
    lap.rotation.y = 0.35;
    box(lap, 0.4, 0.025, 0.26, mat('#b8bec8'), 0, 0, 0);
    const lid = box(lap, 0.4, 0.27, 0.02, mat('#8c94a2'), 0, 0.02, 0.15);
    lid.rotation.x = 0.25;
    box(lap, 0.09, 0.09, 0.02, SCREEN, 0, 0.13, 0.172, false).rotation.x = 0.25;
    g.add(lap);
    cyl(g, 0.05, 0.1, mat('#e0505a'), -0.38, 0.47, 0.46);
    const bits = rise(g, 'code', 3, [0.3, 0.8, 0.4], 0.26);
    return (p, t) => {
      reach(p, 0.95 + Math.sin(t * 15) * 0.07, 0.95 + Math.sin(t * 15 + 2) * 0.07, 0.2);
      p.body.rotation.x = 0.06;
      bits(t);
    };
  },
  cook(g) {
    desk(g, '#e8e4dc', 1.15);
    box(g, 0.36, 0.06, 0.32, mat('#3a3e48'), 0.2, 0.47, 0.44);
    cyl(g, 0.11, 0.16, mat('#d8dce2'), -0.36, 0.47, 0.44);
    ball(g, 0.06, mat('#e85a4a'), -0.12, 0.52, 0.5);
    ball(g, 0.05, mat('#74c062'), -0.14, 0.52, 0.36);
    const pan = live(g, (o) => { cyl(o, 0.16, 0.04, mat('#2a2e38'), 0, 0, 0); box(o, 0.04, 0.03, 0.26, mat('#6a4a30'), 0, 0.01, -0.26); });
    const cake = live(g, (o) => cyl(o, 0.11, 0.03, mat('#f0b860'), 0, 0, 0));
    const steam = rise(g, 'steam', 3, [-0.36, 0.7, 0.44], 0.28, 0.6);
    return (p, t) => {
      const k = (t * 0.8) % 1;
      const up = Math.max(0, Math.sin(k * Math.PI * 1.4));
      pan.position.set(0.2, 0.56 + (k < 0.15 ? k * 0.6 : 0), 0.44);
      cake.position.set(0.2, 0.6 + up * 0.5, 0.44);
      cake.rotation.x = Math.min(1, k * 1.4) * Math.PI * 2;
      p.arms[0].rotation.set(-0.8 - Math.sin(t * 4) * 0.12, 0, 0);
      p.arms[1].rotation.set(-1.1 - (k < 0.15 ? 0.3 : 0), 0, -0.1);
      steam(t);
    };
  },
  sweep(g) {
    const broom = live(g, (o) => {
      cyl(o, 0.02, 0.95, mat('#c89058'), 0, 0.12, 0, true);
      box(o, 0.3, 0.16, 0.09, mat('#f0c860'), 0, 0, 0);
      box(o, 0.32, 0.04, 0.1, mat('#e0505a'), 0, 0.15, 0, false);
    });
    const dust = rise(g, 'steam', 3, [0.1, 0.08, 0.45], 0.2, 0.25);
    return (p, t) => {
      const s = Math.sin(t * 4);
      broom.position.set(s * 0.26, 0, 0.44);
      broom.rotation.set(-0.28, 0, s * 0.22);
      reach(p, 1.1, 0.75, 0.35);
      p.body.rotation.y = s * 0.22;
      dust(t);
    };
  },
  speak(g) {
    mic(g);
    const say = rise(g, 'talk', 2, [0.5, 1.0, 0.2], 0.36, 0.5);
    return (p, t) => {
      p.arms[0].rotation.set(-0.5 - Math.sin(t * 2.6) * 0.35, 0, -0.25);
      p.arms[1].rotation.set(-0.9 + Math.sin(t * 3.1) * 0.45, 0, 0.35);
      p.body.rotation.y = Math.sin(t * 1.1) * 0.22;
      say(t);
    };
  },
  guitar(g) {
    mic(g);
    const gt = live(g, (o) => {
      box(o, 0.3, 0.26, 0.08, mat('#c8642a'), -0.1, -0.13, 0);
      box(o, 0.2, 0.2, 0.082, mat('#e08a40'), -0.1, -0.1, 0.002, false);
      cyl(o, 0.05, 0.02, mat('#3a2418'), -0.1, -0.01, 0.045).rotation.x = Math.PI / 2;
      box(o, 0.46, 0.05, 0.05, mat('#5a3a24'), 0.25, -0.03, 0);
      box(o, 0.1, 0.09, 0.05, mat('#3a2418'), 0.5, -0.05, 0);
    });
    gt.position.set(0, 0.52, 0.22);
    const notes = rise(g, 'note', 4, [0.45, 0.85, 0.25], 0.28, 0.9);
    return (p, t) => {
      gt.rotation.z = 0.32 + Math.sin(t * 3) * 0.04;
      p.arms[0].rotation.set(-0.75 + Math.sin(t * 12) * 0.16, 0, 0.45);
      p.arms[1].rotation.set(-1.0, 0, 0.12);
      p.body.rotation.z = Math.sin(t * 3) * 0.06;
      notes(t);
    };
  },
  piano(g) {
    box(g, 1.15, 0.12, 0.3, mat('#2a2e38'), 0, 0.42, 0.44);
    for (let i = 0; i < 12; i++) box(g, 0.075, 0.03, 0.18, mat('#ffffff'), -0.46 + i * 0.083, 0.53, 0.4, false);
    for (let i = 0; i < 11; i++) if (i % 7 !== 2 && i % 7 !== 6) box(g, 0.04, 0.03, 0.1, mat('#1a1c24'), -0.42 + i * 0.083, 0.55, 0.44, false);
    for (const s of [-1, 1]) { const l = box(g, 0.05, 0.6, 0.05, mat('#6a7080'), s * 0.3, -0.07, 0.44); l.rotation.z = s * 0.5; }
    const notes = rise(g, 'note', 4, [0.4, 0.85, 0.35], 0.28, 0.9);
    return (p, t) => {
      reach(p, 1.0 + Math.max(0, Math.sin(t * 8)) * 0.16, 1.0 + Math.max(0, Math.sin(t * 8 + Math.PI)) * 0.16, 0);
      p.arms[0].rotation.z = Math.sin(t * 1.4) * 0.25;
      p.arms[1].rotation.z = Math.sin(t * 1.7) * 0.25;
      p.body.rotation.z = Math.sin(t * 2) * 0.05;
      notes(t);
    };
  },
  soccer(g) {
    const b = live(g, (o) => {
      ball(o, 0.13, mat('#ffffff'), 0, 0, 0, true);
      for (const [x, y, z] of [[0, 0, 0.1], [0.08, 0.07, -0.05], [-0.08, 0.05, 0.03], [0, -0.1, 0.02]]) ball(o, 0.05, mat('#22242c'), x, y, z);
    });
    return (p, t) => {
      const k = (t * 1.3) % 1;
      const side = Math.floor(t * 1.3) % 2 ? 1 : -1;
      b.position.set(side * 0.12 * (1 - 2 * k), 0.3 + k * (1 - k) * 1.7, 0.42);
      b.rotation.x = t * 6;
      const kick = Math.max(0, 1 - Math.min(k, 1 - k) * 6);
      const foot = k < 0.5 ? side : -side;
      p.legs[foot < 0 ? 0 : 1].rotation.x = -kick * 0.9;
      p.arms[0].rotation.z = -0.5 - kick * 0.3;
      p.arms[1].rotation.z = 0.5 + kick * 0.3;
    };
  },
  rope(g) {
    const pts = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return new THREE.Vector3(Math.cos(a) * 0.52, -Math.sin(a) * 0.78, 0); });
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.018, 4), mat('#ff6b8a'));
    rope.castShadow = true;
    g.add(markLive(rope));
    return (p, t) => {
      const a = t * 7;
      const y = Math.max(0, Math.cos(a)) * 0.2;
      rope.position.set(0, 0.62 + y * 0.4, 0.05);
      rope.rotation.x = -a;
      p.body.position.y = y;
      p.arms[0].rotation.set(-0.3 + Math.sin(a) * 0.12, 0, -0.55);
      p.arms[1].rotation.set(-0.3 + Math.sin(a) * 0.12, 0, 0.55);
      p.legs.forEach((l) => { l.rotation.x = -y * 1.4; });
    };
  },
  racket(g) {
    const r = live(g, (o) => {
      cyl(o, 0.02, 0.26, mat('#4a4e58'), 0, 0, 0, true);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 4, 12), mat('#3c78e0'));
      ring.position.y = 0.38;
      o.add(ring);
      cyl(o, 0.12, 0.008, mat('#f4f8ff'), 0, 0.376, 0).rotation.x = Math.PI / 2;
    });
    const s = live(g, (o) => { cone(o, 0.07, 0.12, mat('#ffffff'), 0, 0.02, 0).rotation.x = Math.PI; ball(o, 0.035, mat('#e0505a'), 0, -0.04, 0); });
    return (p, t) => {
      const k = (t * 0.95) % 1;
      s.position.set(0.46, 0.95 + k * (1 - k) * 3.2, 0.3);
      s.rotation.x = k < 0.5 ? Math.PI : 0;
      const hit = Math.max(0, 1 - Math.min(k, 1 - k) * 7);
      p.arms[1].rotation.set(-1.7 - hit * 0.5, 0, 0.25);
      p.arms[0].rotation.set(-0.4, 0, -0.5);
      r.position.set(0.38, 0.72 + hit * 0.12, 0.33);
      r.rotation.set(0.5 - hit * 0.5, 0, -0.25);
      p.body.position.y = hit * 0.08;
    };
  },
  lift(g) {
    const bells = [-1, 1].map(() => live(g, (o) => {
      cyl(o, 0.02, 0.22, mat('#8c94a2'), 0, -0.11, 0, true);
      for (const y of [-0.13, 0.07]) cyl(o, 0.08, 0.06, mat('#3a3e48'), 0, y, 0);
    }));
    return (p, t) => {
      const k = (Math.sin(t * 3) + 1) / 2;
      bells.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = Math.PI / 2; b.position.set(s * 0.42, 0.72 + k * 0.42, 0.12); });
      p.arms[0].rotation.set(0, 0, -(1.5 + k * 1.15));
      p.arms[1].rotation.set(0, 0, 1.5 + k * 1.15);
      p.body.position.y = -(1 - k) * 0.03;
    };
  },
  play(g) {
    const kite = live(g, (o) => {
      const d = box(o, 0.4, 0.4, 0.02, mat('#ff8a5a'), 0, -0.2, 0);
      d.rotation.z = Math.PI / 4;
      box(o, 0.2, 0.2, 0.03, mat('#ffd23d'), 0, -0.1, 0, false).rotation.z = Math.PI / 4;
      for (let i = 0; i < 3; i++) box(o, 0.1, 0.05, 0.02, mat(['#5b8def', '#ff6b8a', '#5bc08a'][i]), Math.sin(i) * 0.05, -0.45 - i * 0.13, 0, false);
    });
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1, 0.012), mat('#f4f4f8'));
    g.add(markLive(line));
    const hand = new THREE.Vector3(0.42, 1.02, 0.1);
    return (p, t) => {
      kite.position.set(0.95 + Math.sin(t * 1.3) * 0.15, 1.85 + Math.sin(t * 2.1) * 0.12, 0.05);
      kite.rotation.z = -0.35 + Math.sin(t * 1.7) * 0.2;
      line.position.lerpVectors(hand, kite.position, 0.5);
      line.scale.y = hand.distanceTo(kite.position);
      line.rotation.z = -Math.atan2(kite.position.x - hand.x, kite.position.y - hand.y);
      const hop = Math.abs(Math.sin(t * 4));
      p.arms[1].rotation.set(0, 0, 2.5);
      p.arms[0].rotation.set(0, 0, -1.6 - hop * 0.8);
      p.legs[0].rotation.x = Math.sin(t * 4) * 0.5;
      p.legs[1].rotation.x = -Math.sin(t * 4) * 0.5;
      p.body.position.y = hop * 0.1;
    };
  },
  paint(g) {
    const e = new THREE.Group();
    e.position.set(0.72, 0, 0.12);
    e.rotation.y = -0.3;
    for (const s of [-1, 1]) box(e, 0.04, 1.05, 0.04, mat('#a06a3a'), s * 0.2, 0, 0).rotation.z = s * 0.1;
    box(e, 0.6, 0.48, 0.03, mat('#ffffff'), 0, 0.45, 0.04);
    box(e, 0.54, 0.16, 0.035, mat('#7cc46a'), 0, 0.48, 0.045, false);
    box(e, 0.54, 0.26, 0.035, mat('#9ad4f4'), 0, 0.64, 0.045, false);
    ball(e, 0.06, mat('#ffd23d'), 0.16, 0.8, 0.05);
    cone(e, 0.12, 0.2, mat('#e0505a'), -0.1, 0.68, 0.05);
    g.add(e);
    const brush = live(g, (o) => { cyl(o, 0.014, 0.24, mat('#c89058'), 0, 0, 0, true); ball(o, 0.03, mat('#5b8def'), 0, 0.25, 0); });
    const pal = live(g, (o) => { cyl(o, 0.15, 0.025, mat('#e8c890'), 0, 0, 0); ['#e0505a', '#5b8def', '#ffd23d', '#5bc08a'].forEach((c, i) => ball(o, 0.03, mat(c), Math.cos(i * 1.5) * 0.09, 0.03, Math.sin(i * 1.5) * 0.09)); });
    pal.position.set(-0.24, 0.46, 0.34);
    pal.rotation.x = 0.35;
    return (p, t) => {
      const w = Math.sin(t * 4.5);
      p.arms[0].rotation.set(-1.1, 0, 0.1);
      p.arms[1].rotation.set(-0.7, 0, 1.25 + w * 0.18);
      brush.position.set(0.5, 0.72 + w * 0.08, 0.24);
      brush.rotation.z = -0.9;
      p.body.rotation.y = 0.35;
    };
  },
  lab(g) {
    desk(g, '#e4e8ee', 1.1);
    const flask = (x: number, c: string, s: number) => { cone(g, 0.12 * s, 0.24 * s, mat(c), x, 0.47 + 0.12 * s, 0.44); cyl(g, 0.035 * s, 0.14 * s, mat('#e8f4fa'), x, 0.47 + 0.2 * s, 0.44); };
    flask(-0.34, '#5bc0a8', 1);
    flask(0.36, '#b88af0', 0.85);
    const tube = live(g, (o) => { cyl(o, 0.035, 0.2, mat('#e8f4fa'), 0, 0, 0); cyl(o, 0.037, 0.1, mat('#ff8a5a'), 0, -0.002, 0); });
    const fizz = rise(g, 'bubble', 4, [-0.34, 0.8, 0.44], 0.17, 0.6);
    return (p, t) => {
      const k = Math.sin(t * 2.4);
      tube.position.set(0.05, 0.66, 0.42);
      tube.rotation.z = k * 0.5;
      p.arms[0].rotation.set(-0.8, 0, 0.1);
      p.arms[1].rotation.set(-1.25, 0, -0.45 - k * 0.12);
      p.body.rotation.x = 0.05;
      fizz(t);
    };
  },
  build(g) {
    desk(g, '#b08a62', 1.1);
    /* 책상 위 작은 로봇 */
    const bot = live(g, (o) => { box(o, 0.2, 0.18, 0.16, mat('#4aa8c9'), 0, 0.05, 0); for (const s of [-1, 1]) { box(o, 0.06, 0.06, 0.12, mat('#3a3e48'), s * 0.06, 0, 0); box(o, 0.05, 0.14, 0.06, mat('#8c94a2'), s * 0.13, 0.07, 0); } });
    bot.position.set(-0.26, 0.47, 0.44);
    const head = live(bot, (o) => { box(o, 0.18, 0.13, 0.14, mat('#f0b43c'), 0, 0, 0); for (const s of [-1, 1]) box(o, 0.035, 0.035, 0.02, SCREEN, s * 0.045, 0.05, 0.07, false); cyl(o, 0.01, 0.07, mat('#8c94a2'), 0, 0.13, 0, true); ball(o, 0.022, mat('#e0505a'), 0, 0.21, 0); });
    head.position.y = 0.23;
    box(g, 0.22, 0.05, 0.16, mat('#d8b070'), 0.24, 0.47, 0.44);
    const hammer = live(g, (o) => { cyl(o, 0.018, 0.3, mat('#a06a3a'), 0, 0, 0, true); box(o, 0.18, 0.08, 0.08, mat('#6a7080'), 0, 0.28, 0); });
    return (p, t) => {
      const k = Math.pow(Math.abs(Math.sin(t * 3.4)), 0.6);
      hammer.position.set(0.3, 0.6 + k * 0.12, 0.28);
      hammer.rotation.x = 1.45 - k * 1.1;
      p.arms[0].rotation.set(-0.9, 0, -0.05);
      p.arms[1].rotation.set(-1.0 - k * 0.6, 0, -0.05);
      head.rotation.y = Math.sin(t * 1.5) * 0.6;
    };
  },
  care(g) {
    desk(g, '#dff2ec');
    box(g, 0.36, 0.24, 0.2, mat('#ffffff'), -0.24, 0.47, 0.44);
    box(g, 0.05, 0.14, 0.21, mat('#3cb06a'), -0.24, 0.52, 0.44, false);
    box(g, 0.14, 0.05, 0.21, mat('#3cb06a'), -0.24, 0.565, 0.44, false);
    box(g, 0.14, 0.04, 0.04, mat('#8c94a2'), -0.24, 0.71, 0.44, false);
    const roll = live(g, (o) => { cyl(o, 0.07, 0.1, mat('#fff8ec'), 0, -0.05, 0); cyl(o, 0.025, 0.105, mat('#e0d4c0'), 0, -0.05, 0); });
    const hearts = rise(g, 'heart', 3, [0.3, 0.85, 0.35], 0.24, 0.7);
    return (p, t) => {
      const a = t * 3;
      roll.position.set(0.12 + Math.cos(a) * 0.06, 0.62 + Math.sin(a) * 0.04, 0.42);
      roll.rotation.x = a;
      reach(p, 1.0 + Math.sin(a) * 0.12, 1.0 + Math.cos(a) * 0.12, 0.3);
      hearts(t);
    };
  },
  carry(g) {
    const b = live(g, (o) => {
      box(o, 0.46, 0.2, 0.3, mat('#c89058'), 0, 0, 0);
      box(o, 0.48, 0.04, 0.32, mat('#a06a3a'), 0, 0.18, 0);
      ['#e04040', '#f0a020', '#60b040', '#f0d040', '#e04040'].forEach((c, i) => ball(o, 0.075, mat(c), -0.15 + (i % 3) * 0.15, 0.24, i < 3 ? 0.06 : -0.07));
      box(o, 0.05, 0.3, 0.05, mat('#e8c890'), 0.17, 0.16, -0.05).rotation.z = -0.2;
    });
    return (p, t) => {
      const w = Math.sin(t * 5);
      reach(p, 1.15, 1.15, 0.1);
      b.position.set(0, 0.5 + Math.abs(w) * 0.03, 0.4);
      p.legs[0].rotation.x = w * 0.35;
      p.legs[1].rotation.x = -w * 0.35;
      p.body.position.y = Math.abs(w) * 0.03;
    };
  },
  film(g) {
    for (let i = 0; i < 3; i++) { const l = cyl(g, 0.02, 0.62, mat('#3a3e48'), 0.52 + Math.cos(i * 2.1) * 0.1, 0, 0.3 + Math.sin(i * 2.1) * 0.1, true); l.rotation.set(-Math.sin(i * 2.1) * 0.25, 0, Math.cos(i * 2.1) * 0.25); }
    const cam = live(g, (o) => {
      box(o, 0.2, 0.18, 0.3, mat('#2a2e38'), 0, 0, 0);
      cyl(o, 0.07, 0.12, mat('#5a606c'), 0, 0.03, 0.2).rotation.x = Math.PI / 2;
      for (const z of [-0.08, 0.07]) { const r = cyl(o, 0.08, 0.05, mat('#4a4e58'), 0, 0.22, z); r.rotation.z = Math.PI / 2; }
      ball(o, 0.025, mat('#ff3a3a'), 0.06, 0.2, 0.14);
    });
    cam.position.set(0.52, 0.62, 0.3);
    return (p, t) => {
      cam.rotation.y = Math.sin(t * 0.9) * 0.5;
      p.arms[1].rotation.set(-1.0, 0, 0.55);
      p.arms[0].rotation.set(-1.5 + Math.sin(t * 2) * 0.1, 0, -0.35);
      p.body.rotation.y = cam.rotation.y * 0.4;
    };
  },
  stroll(g) {
    const dog = makeDog();
    dog.g.position.set(0.62, 0, 0.28);
    dog.g.rotation.y = 0.25;
    g.add(markLive(dog.g));
    const lead = box(g, 0.012, 0.42, 0.012, mat('#e0483c'), 0.44, 0.24, 0.3, false);
    lead.rotation.z = 0.75;
    return (p, t) => {
      const w = Math.sin(t * 5);
      p.legs[0].rotation.x = w * 0.5;
      p.legs[1].rotation.x = -w * 0.5;
      p.arms[0].rotation.x = -w * 0.4;
      p.arms[1].rotation.set(-0.5, 0, 0.15);
      p.body.position.y = Math.abs(w) * 0.04;
      dog.trot(t, true);
    };
  },
};

export interface Scene { g: THREE.Group; parasol: THREE.Object3D; update: (p: Person, t: number) => void }

/** 활동 소품 한 벌. 비 오는 날에는 큰 파라솔을 편다 */
export function makeScene(pose: Pose): Scene {
  const g = new THREE.Group();
  const move = MAKE[pose](g);
  const parasol = live(g, (o) => {
    cyl(o, 0.03, 2.0, mat('#d8dce2'), -0.62, 0, -0.32, true);
    cone(o, 1.05, 0.4, mat('#ff8a5a'), -0.3, 2.05, 0.05);
    cone(o, 0.5, 0.2, mat('#ffffff'), -0.3, 2.17, 0.05);
  });
  bake(g);
  return { g, parasol, update: move };
}

/** 서 있는 자세로 되돌린다 */
export function relax(p: Person) {
  for (const l of [...p.legs, ...p.arms]) l.rotation.set(0, 0, 0);
  p.body.rotation.set(0, 0, 0);
  p.body.position.set(0, 0, 0);
}
