import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Expression } from './engine';
import { FRIENDS } from './friends';
import { DISTRICTS, HAIR_COLORS, PLACES } from './data';
import { gradeLabel } from './calendar';
import { skyOf, type Sky } from './render';
import { buildTown as layoutTown, findPath } from './towntop';
import { FieldKey, FriendId, Look, PlaceId, Stage } from './types';
import type { Season } from './world';
import type { WorldEffect } from './WorldView';
import {
  BULB, Person, SCREEN, Town, WINDOW, buildTown, disposeTown, makePerson, shapeTexture, skyTexture, tileCenter,
} from './town3d/build';

export interface Town3DProps {
  stage: Stage;
  season: Season;
  look: Look;
  expr: Expression;
  open: PlaceId[];
  labels: Partial<Record<PlaceId, string>>;
  props: FieldKey[];
  trophies: number;
  friends: FriendId[];
  rain: boolean;
  /** 아이가 있는 곳(또는 가야 할 곳) */
  at: PlaceId;
  /** 늘어날 때마다 at 으로 걸어간다 */
  trip?: number;
  /** 처음 그릴 때 이 장소 앞에서 시작한다(카메라가 거기서 물러난다) */
  emergeFrom?: PlaceId | null;
  /** 도착해서 장소 화면이 되었을 때 */
  onEnter?: (p: PlaceId) => void;
  onPlace?: (p: PlaceId) => void;
  /** 장소 화면 — 이 건물 앞으로 다가가 크게 보여 준다 */
  focus?: PlaceId | null;
  /** 활동 결과 연출 */
  effect?: WorldEffect | null;
}

const LAYOUT = layoutTown();
const STEP_S = 0.075; // 한 칸 걷는 시간
const MAX_WALK_S = 1.6;
const CAM_S = 0.85; // 카메라가 옮겨 가는 시간

type Phase =
  | { k: 'idle' }
  | { k: 'walk'; pts: THREE.Vector3[]; t: number; dur: number; to: PlaceId }
  | { k: 'arrive'; place: PlaceId; t: number }
  | { k: 'inside'; place: PlaceId };

interface Fx { sp: THREE.Sprite; v: THREE.Vector3; life: number; max: number; size: number; spin?: boolean }

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useHour() {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const id = window.setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return hour;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const FOV = 32;
/** 마을 화면 — 아이를 가운데 두고 두세 구역이 보이게(마을 끝을 넘지 않게) */
function followView(center: THREE.Vector3, aspect: number) {
  const vfov = THREE.MathUtils.degToRad(FOV);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const pitch = THREE.MathUtils.degToRad(47);
  /* 넓은 화면은 조금 더, 좁은 화면은 건물 두 채 반 정도 */
  const halfW = Math.min(10.5, Math.max(7.2, 7.2 * aspect));
  const d = Math.max(halfW / Math.tan(hfov / 2), 6.5 / Math.tan(vfov / 2));
  const tgt = new THREE.Vector3(
    THREE.MathUtils.clamp(center.x, -14.5 + halfW * 0.8, 16.5 - halfW * 0.8),
    0,
    THREE.MathUtils.clamp(center.z - 1.2, -14, 15),
  );
  const pos = new THREE.Vector3(tgt.x, Math.sin(pitch) * d, tgt.z + Math.cos(pitch) * d);
  return { pos, tgt };
}

/** 장소 앞 — 건물과 아이가 한 화면에 크게 */
function closeup(town: Town, place: PlaceId, aspect: number) {
  const f = town.front[place];
  const h = Math.max(2.2, Math.min(5, town.top[place]));
  /* 건물 앞면과 그 앞에 선 아이(1칸 앞)가 함께 들어오게 */
  const tgt = new THREE.Vector3(f.x, h * 0.4, f.z - 0.2);
  const vfov = THREE.MathUtils.degToRad(FOV);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const needH = (h + 1.2) / 2;
  const needW = 3.3;
  const d = Math.max(needH / Math.tan(vfov / 2), needW / Math.tan(hfov / 2)) + 2.2;
  const pitch = THREE.MathUtils.degToRad(26);
  const pos = new THREE.Vector3(f.x + d * 0.1, tgt.y + Math.sin(pitch) * d, tgt.z + Math.cos(pitch) * d);
  return { pos, tgt };
}

/** 3D 꿈마을 — 지도와 장소 화면을 한 무대에서. 장소를 고르면 아이가 길을 따라 걷고, 도착하면 카메라가 건물 앞으로 다가간다 */
export default function Town3D(p: Town3DProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const signRefs = useRef<Partial<Record<PlaceId, HTMLButtonElement | null>>>({});
  const distRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const hour = useHour();
  const sky: Sky = skyOf(hour);
  const openKey = p.open.join(',');
  const openSet = useMemo(() => new Set(p.open), [openKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = useRef(p);
  live.current = p;

  /* 무대 — 처음 한 번 만들고, 계절·열린 곳·소품이 바뀌면 마을만 다시 세운다 */
  const stage = useRef<{
    renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
    sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; town: Town | null;
    kid: Person | null; friends: Map<FriendId, Person>; fx: Fx[]; weather: THREE.InstancedMesh | null;
    snow: THREE.Points | null; cloud: THREE.Sprite; marker: THREE.Group;
  } | null>(null);
  const [ready, setReady] = useState(false);

  const kid = useRef({ pos: tileCenter(LAYOUT.lots[p.emergeFrom ?? p.at].stand), face: 0, place: p.emergeFrom ?? p.at, walkT: 0 });
  const phase = useRef<Phase>(p.emergeFrom ? { k: 'inside', place: p.emergeFrom } : p.focus ? { k: 'inside', place: p.focus } : { k: 'idle' });
  const cam = useRef<{ from: { pos: THREE.Vector3; tgt: THREE.Vector3 } | null; key: string; t: number; pos: THREE.Vector3; tgt: THREE.Vector3 }>({
    from: null, key: '', t: 1, pos: new THREE.Vector3(), tgt: new THREE.Vector3(),
  });
  const hover = useRef<PlaceId | null>(null);
  const emerged = useRef(false);
  /* 손으로 끌어 둘러보기 */
  const pan = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const lookInit = useRef(false);
  const drag = useRef<{ x: number; y: number; px: number; pz: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  /* 무대 만들기 */
  useEffect(() => {
    const cv = canvasRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'low-power' });
    } catch {
      return;
    }
    const low = (navigator.hardwareConcurrency ?? 8) <= 4;
    renderer.setPixelRatio(Math.min(low ? 1.25 : 2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
    const hemi = new THREE.HemisphereLight('#dfefff', '#5a6a4a', 1.4);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff6e0', 2.6);
    sun.position.set(14, 30, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);
    /* 아이 표시 — 발밑 고리와 머리 위 다이아몬드(멀리서도 보이게) */
    const marker = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.52, 24), new THREE.MeshBasicMaterial({ color: '#ffd23d', transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    marker.add(ring);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshLambertMaterial({ color: '#ffd23d', emissive: '#ff9a20', emissiveIntensity: 0.5, flatShading: true }));
    gem.scale.y = 1.4;
    gem.name = 'gem';
    marker.add(gem);
    scene.add(marker);
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: shapeTexture('cloud'), transparent: true, depthWrite: false }));
    cloud.visible = false;
    scene.add(cloud);
    stage.current = { renderer, scene, camera, sun, hemi, town: null, kid: null, friends: new Map(), fx: [], weather: null, snow: null, cloud, marker };
    setReady(true);
    return () => {
      const s = stage.current;
      if (s?.town) { disposeTown(s.town.root); }
      renderer.dispose();
      renderer.forceContextLoss();
      stage.current = null;
    };
  }, []);

  /* 마을 세우기 */
  const townKey = `${p.season}|${openKey}|${p.props.join(',')}|${p.trophies}`;
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    if (s.town) { s.scene.remove(s.town.root); disposeTown(s.town.root); }
    s.town = buildTown(LAYOUT, { season: p.season, open: openSet, props: p.props, trophies: p.trophies });
    s.scene.add(s.town.root);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, townKey]);

  /* 하늘과 빛 — 시각·계절 */
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    const old = s.scene.background as THREE.Texture | null;
    s.scene.background = skyTexture(sky, p.season);
    old?.dispose?.();
    const night = sky === 'night';
    const dusk = sky === 'dusk';
    s.hemi.intensity = night ? 0.55 : dusk ? 0.9 : 1.15;
    s.hemi.color.set(night ? '#7a8ac8' : dusk ? '#ffd0b0' : '#dfefff');
    s.sun.intensity = night ? 0.45 : dusk ? 1.6 : 2.6;
    s.sun.color.set(night ? '#9ab0ff' : dusk ? '#ffb070' : '#fff6e0');
    s.sun.position.set(dusk ? -22 : 16, dusk ? 12 : 22, 12);
    WINDOW.emissiveIntensity = night ? 0.9 : dusk ? 0.35 : 0;
    BULB.emissiveIntensity = night ? 1.4 : dusk ? 0.8 : 0.15;
    SCREEN.emissiveIntensity = night ? 1.2 : 0.6;
    s.scene.fog = new THREE.Fog(night ? '#1a2240' : dusk ? '#c08890' : '#cfe4f0', 70, 170);
  }, [ready, sky, p.season]);

  /* 아이와 친구들 */
  const hairColor = HAIR_COLORS[p.look.hair % HAIR_COLORS.length];
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    if (s.kid) { s.scene.remove(s.kid.g); disposeTown(s.kid.g); }
    s.kid = makePerson({ hair: hairColor, style: p.look.style, stage: p.stage, expr: p.expr });
    s.kid.g.traverse((c) => { c.castShadow = true; });
    s.scene.add(s.kid.g);
  }, [ready, hairColor, p.look.style, p.stage, p.expr]);
  const friendKey = `${p.friends.join(',')}|${openKey}|${p.stage}`;
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    for (const f of s.friends.values()) { s.scene.remove(f.g); disposeTown(f.g); }
    s.friends.clear();
    for (const f of FRIENDS) {
      if (!p.friends.includes(f.id) || !openSet.has(f.place)) continue;
      const fp = makePerson({ hair: f.hair, style: f.style, stage: p.stage, expr: 'happy', shirt: f.shirt });
      const at = tileCenter(LAYOUT.lots[f.place].stand);
      fp.g.position.set(at.x + 1.05, 0, at.z - 0.35);
      fp.g.rotation.y = -0.5;
      s.scene.add(fp.g);
      s.friends.set(f.id, fp);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, friendKey]);

  /* 비·눈 */
  const weatherKey = p.rain ? 'rain' : p.season === '겨울' ? 'snow' : 'none';
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    if (s.weather) { s.scene.remove(s.weather); s.weather.geometry.dispose(); s.weather = null; }
    if (s.snow) { s.scene.remove(s.snow); s.snow.geometry.dispose(); s.snow = null; }
    if (weatherKey === 'rain') {
      const n = 500;
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), new THREE.MeshBasicMaterial({ color: '#b8d0ff', transparent: true, opacity: 0.6 }), n);
      const d = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        d.position.set((Math.random() - 0.5) * 40, Math.random() * 18, (Math.random() - 0.5) * 44);
        d.rotation.z = 0.12;
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
      }
      m.frustumCulled = false;
      s.weather = m;
      s.scene.add(m);
    } else if (weatherKey === 'snow') {
      const n = 600;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 40; pos[i * 3 + 1] = Math.random() * 16; pos[i * 3 + 2] = (Math.random() - 0.5) * 44; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }));
      pts.frustumCulled = false;
      s.snow = pts;
      s.scene.add(pts);
    }
  }, [ready, weatherKey]);

  /* 걷기 시작 */
  const startWalk = (to: PlaceId) => {
    pan.current.set(0, 0, 0);
    const k = kid.current;
    const from = LAYOUT.lots[k.place].stand;
    const target = LAYOUT.lots[to].stand;
    if (reduceMotion()) {
      k.pos.copy(tileCenter(target));
      k.place = to;
      phase.current = { k: 'inside', place: to };
      cam.current.t = 1;
      cam.current.key = '';
      live.current.onEnter?.(to);
      return;
    }
    if (from.x === target.x && from.y === target.y) { phase.current = { k: 'arrive', place: to, t: 0 }; return; }
    const pts = findPath(LAYOUT, from, target).map(tileCenter);
    phase.current = { k: 'walk', pts, t: 0, dur: Math.min(MAX_WALK_S, pts.length * STEP_S), to };
  };

  const lastTrip = useRef(p.trip ?? 0);
  useEffect(() => {
    if ((p.trip ?? 0) === lastTrip.current) return;
    lastTrip.current = p.trip ?? 0;
    startWalk(p.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.trip]);

  /* 장소 화면이 끝나면 지도로 — 장소 화면이 바로 열렸으면(안전장치) 그 앞에 선다 */
  useEffect(() => {
    const ph = phase.current;
    if (p.focus) {
      if (ph.k === 'inside' && ph.place === p.focus) return;
      if (ph.k === 'arrive' && ph.place === p.focus) { phase.current = { k: 'inside', place: p.focus }; return; }
      kid.current.pos.copy(tileCenter(LAYOUT.lots[p.focus].stand));
      kid.current.place = p.focus;
      phase.current = { k: 'inside', place: p.focus };
    } else if (ph.k === 'inside') {
      phase.current = { k: 'idle' };
    }
  }, [p.focus]);

  /* 결과 연출 */
  useEffect(() => {
    const s = stage.current;
    const e = p.effect;
    if (!s || !e) return;
    const head = kid.current.pos.clone();
    head.y = (s.kid?.height ?? 1.2) + 0.15;
    const R = Math.random;
    const add = (kind: 'spark' | 'heart' | 'drop', n: number, f: (i: number) => Omit<Fx, 'sp'>) => {
      for (let i = 0; i < n; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: shapeTexture(kind), transparent: true, depthWrite: false }));
        const fx = { sp, ...f(i) };
        sp.position.copy(head);
        sp.scale.setScalar(fx.size);
        s.scene.add(sp);
        s.fx.push(fx);
      }
    };
    switch (e.kind) {
      case 'great':
        add('spark', 16, () => ({ v: new THREE.Vector3((R() - 0.5) * 2.2, 1.6 + R() * 1.6, (R() - 0.5) * 1.2), life: 0, max: 1.3, size: 0.28 + R() * 0.2, spin: true }));
        break;
      case 'ok':
        add('spark', 6, () => ({ v: new THREE.Vector3((R() - 0.5) * 1.2, 1.0 + R() * 0.8, 0), life: 0, max: 1, size: 0.2 }));
        break;
      case 'heart':
        add('heart', 4, (i) => ({ v: new THREE.Vector3((i - 1.5) * 0.35, 0.9, 0.2), life: 0, max: 1.5, size: 0.32 }));
        break;
      case 'fail':
      case 'sick':
        s.cloud.visible = true;
        s.cloud.userData.until = performance.now() + 1500;
        add('drop', 14, () => ({ v: new THREE.Vector3(0, -2.6 - R(), 0), life: -R() * 0.9, max: 0.55, size: 0.14 }));
        break;
    }
  }, [p.effect]);

  /* 그리기 */
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    const box = boxRef.current!;
    const resize = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h) return;
      s.renderer.setSize(w, h, false);
      s.camera.aspect = w / h;
      s.camera.updateProjectionMatrix();
      cam.current.key = ''; // 화면 비율이 바뀌면 자리를 다시 잡는다
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();

    let raf = 0;
    let last = performance.now();
    let t = 0;
    const v = new THREE.Vector3();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      t += dt;
      const o = live.current;
      const k = kid.current;
      const town = s.town;
      if (!town) return;
      let ph = phase.current;

      /* 아이 움직임 */
      let walking = false;
      if (ph.k === 'walk') {
        ph.t += dt;
        walking = true;
        const f = Math.min(1, ph.t / ph.dur);
        const pos = f * (ph.pts.length - 1);
        const i = Math.floor(pos);
        const a = ph.pts[i];
        const b = ph.pts[Math.min(ph.pts.length - 1, i + 1)];
        const nx = a.x + (b.x - a.x) * (pos - i);
        const nz = a.z + (b.z - a.z) * (pos - i);
        if (Math.abs(nx - k.pos.x) + Math.abs(nz - k.pos.z) > 1e-4) k.face = Math.atan2(nx - k.pos.x, nz - k.pos.z);
        k.pos.set(nx, 0, nz);
        if (f >= 1) { k.place = ph.to; ph = phase.current = { k: 'arrive', place: ph.to, t: 0 }; }
      }
      if (ph.k === 'arrive') {
        ph.t += dt;
        if (ph.t >= CAM_S) { const pl = ph.place; ph = phase.current = { k: 'inside', place: pl }; o.onEnter?.(pl); }
      }
      /* 멈춰 있으면 카메라 쪽을 본다 */
      const faceTo = walking ? k.face : 0;
      if (s.kid) {
        const g = s.kid.g;
        g.position.copy(k.pos);
        let dr = faceTo - g.rotation.y;
        dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        g.rotation.y += dr * Math.min(1, dt * (walking ? 18 : 8));
        k.walkT += dt * (walking ? 14 : 0);
        const sw = walking ? Math.sin(k.walkT) * 0.7 : 0;
        s.kid.legs[0].rotation.x = sw;
        s.kid.legs[1].rotation.x = -sw;
        s.kid.arms[0].rotation.x = -sw * 0.8;
        s.kid.arms[1].rotation.x = sw * 0.8;
        s.kid.body.position.y = walking ? Math.abs(Math.sin(k.walkT)) * 0.06 : Math.sin(t * 2.2) * 0.012;
        /* 장소 화면에서 좋은 일이 있으면 폴짝 */
        if (ph.k === 'inside' && s.fx.length && s.fx[0].sp.material.map === shapeTexture('spark')) s.kid.body.position.y += Math.abs(Math.sin(t * 9)) * 0.12;
      }
      for (const f of s.friends.values()) f.body.position.y = Math.abs(Math.sin(t * 2 + f.g.position.x)) * 0.03;

      /* 카메라 */
      const focusPlace = ph.k === 'arrive' ? ph.place : ph.k === 'inside' ? ph.place : null;
      const key = focusPlace ? `f:${focusPlace}` : 'o';
      const ff = focusPlace ? town.front[focusPlace] : null;
      const c = cam.current;
      /* 마을 화면은 아이(+손으로 끈 만큼)를 부드럽게 따라간다 */
      const lookWant = k.pos.clone().add(pan.current);
      if (c.key === '' || !lookInit.current) { look.current.copy(lookWant); lookInit.current = true; }
      else look.current.lerp(lookWant, Math.min(1, dt * (drag.current ? 14 : 4)));
      const want = focusPlace ? closeup(town, focusPlace, s.camera.aspect) : followView(look.current, s.camera.aspect);
      if (key !== c.key) {
        if (c.key === '') {
          /* 처음이거나 화면 크기가 바뀌었으면 바로 그 자리. 처음 열 때 장소 앞에서 시작했으면 거기서 물러난다 */
          c.from = null;
          c.t = 1;
          if (!emerged.current && o.emergeFrom && !focusPlace && !reduceMotion()) { c.from = closeup(town, o.emergeFrom, s.camera.aspect); c.t = 0; }
        } else {
          c.from = reduceMotion() ? null : { pos: s.camera.position.clone(), tgt: c.tgt.clone() };
          c.t = c.from ? 0 : 1;
        }
        emerged.current = true;
        c.key = key;
      }
      if (c.t < 1 && c.from) {
        c.t = Math.min(1, c.t + dt / CAM_S);
        const e = ease(c.t);
        c.pos.lerpVectors(c.from.pos, want.pos, e);
        c.tgt.lerpVectors(c.from.tgt, want.tgt, e);
        /* 멀리 갈 때는 살짝 위로 떠서 날아간다 */
        c.pos.y += Math.sin(e * Math.PI) * 2.5;
      } else {
        c.pos.copy(want.pos);
        c.tgt.copy(want.tgt);
      }
      s.camera.position.copy(c.pos);
      /* 첫 화면(누를 수 없는 마을)은 천천히 둘러본다 */
      if (!o.onPlace && !focusPlace) {
        const a = Math.sin(t * 0.18) * 0.32;
        const dx = s.camera.position.x - c.tgt.x;
        const dz = s.camera.position.z - c.tgt.z;
        s.camera.position.x = c.tgt.x + dx * Math.cos(a) + dz * Math.sin(a);
        s.camera.position.z = c.tgt.z - dx * Math.sin(a) + dz * Math.cos(a);
      }
      s.camera.lookAt(c.tgt);

      /* 장소 화면에서는 카메라 바로 앞 나무도 잠시 치운다 */
      for (const tr of town.trees) tr.visible = !ff || !(tr.position.z > ff.z + 1.2 && Math.abs(tr.position.x - ff.x) < 4.5);
      /* 아이 표시 */
      s.marker.visible = !focusPlace;
      s.marker.position.copy(k.pos);
      const gem = s.marker.getObjectByName('gem')!;
      gem.position.y = (s.kid?.height ?? 1.2) + 0.75 + Math.sin(t * 3) * 0.12;
      gem.rotation.y = t * 2;
      /* 자동차 */
      for (const car of town.cars) {
        const span = car.max - car.min;
        /* 길에 선 아이 앞에서는 멈춘다 */
        const cp = car.obj.position;
        const ahead = car.axis === 'x' ? (k.pos.x - cp.x) * car.dir : (k.pos.z - cp.z) * car.dir;
        const side = car.axis === 'x' ? Math.abs(k.pos.z - car.lane) : Math.abs(k.pos.x - car.lane);
        const stop = side < 0.7 && ahead > 0 && ahead < 1.6;
        if (!stop) car.at = (car.at + (car.speed * dt) / span) % 1;
        const v0 = car.dir > 0 ? car.min + car.at * span : car.max - car.at * span;
        if (car.axis === 'x') { car.obj.position.set(v0, 0, car.lane); car.obj.rotation.y = car.dir > 0 ? 0 : Math.PI; }
        else { car.obj.position.set(car.lane, 0, v0); car.obj.rotation.y = car.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
      }
      /* 살아 있는 것들 */
      for (const tr of town.trees) tr.rotation.z = Math.sin(t * 1.3 + tr.userData.sway) * 0.025;
      for (const a of town.animated) {
        const u = a.userData;
        if (u.spin) a.rotation.y = t * 1.2;
        else if (u.gear) a.rotation.z = t * 1.5;
        else if (u.dish) a.rotation.z = Math.sin(t * 0.5) * 0.4;
        else if (u.fountain) a.scale.setScalar(0.32 + Math.abs(Math.sin(t * 3)) * 0.12);
        else if (u.blink) a.visible = Math.floor(t * 1.5) % 2 === 0;
        else if (u.bob !== undefined) a.position.y = 0.72 + Math.sin(t * 2 + u.bob) * 0.06;
        else if (u.shine) a.rotation.y = t * 0.8;
      }
      /* 눌러 볼 수 있는 건물 — 마우스를 올리면 살짝 커진다.
         장소 화면에서는 카메라와 그 건물 사이(앞 구역)의 건물을 잠시 치운다 */
      for (const pl of PLACES) {
        const g = town.buildings[pl.id];
        if (!g) continue;
        const fr = town.front[pl.id];
        g.visible = !ff || !(fr.z > ff.z + 1 && Math.abs(fr.x - ff.x) < 6.5);
        const want2 = hover.current === pl.id && !focusPlace ? 1.04 : 1;
        const sc = g.scale.y + (want2 - g.scale.y) * Math.min(1, dt * 12);
        g.scale.set(1 + (sc - 1) * 0.5, sc, 1 + (sc - 1) * 0.5);
      }

      /* 비·눈 */
      if (s.weather) {
        s.weather.position.y = -((t * 14) % 6);
      }
      if (s.snow) {
        const pos = s.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - dt * 1.1;
          if (y < 0) y += 16;
          pos.setY(i, y);
          pos.setX(i, pos.getX(i) + Math.sin(t + i) * dt * 0.2);
        }
        pos.needsUpdate = true;
      }

      /* 결과 연출 */
      for (let i = s.fx.length - 1; i >= 0; i--) {
        const f = s.fx[i];
        f.life += dt;
        if (f.life < 0) { f.sp.visible = false; continue; }
        f.sp.visible = true;
        f.sp.position.addScaledVector(f.v, dt);
        if (f.sp.material.map === shapeTexture('drop') && f.sp.position.y < 0.05) f.sp.position.y = (s.kid?.height ?? 1.2) + 0.35;
        f.v.y -= f.spin ? dt * 2.4 : 0;
        if (f.spin) f.sp.material.rotation += dt * 4;
        f.sp.material.opacity = 1 - Math.max(0, (f.life - f.max * 0.6) / (f.max * 0.4));
        if (f.life >= f.max) { s.scene.remove(f.sp); f.sp.material.dispose(); s.fx.splice(i, 1); }
      }
      if (s.cloud.visible) {
        s.cloud.position.set(k.pos.x, (s.kid?.height ?? 1.2) + 0.55, k.pos.z);
        s.cloud.scale.set(0.9, 0.9, 0.9);
        if (performance.now() > (s.cloud.userData.until ?? 0)) s.cloud.visible = false;
      }

      s.renderer.render(s.scene, s.camera);

      /* 간판 — 건물 꼭대기 위에 붙어 다닌다 */
      const W = box.clientWidth;
      const H = box.clientHeight;
      for (const pl of PLACES) {
        const el = signRefs.current[pl.id];
        if (!el) continue;
        const show = !focusPlace || focusPlace === pl.id;
        v.copy(town.signAt[pl.id]).project(s.camera);
        let y = (1 - (v.y + 1) / 2) * H;
        const x = ((v.x + 1) / 2) * W;
        if (focusPlace) y = Math.max(18, y);
        const vis = show && v.z < 1 && x > -40 && x < W + 40 && y > -20 && y < H + 20;
        el.style.display = vis ? '' : 'none';
        if (vis) el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
      }
      for (const d of town.districtAt) {
        const el = distRefs.current[d.id];
        if (!el) continue;
        v.copy(d.at).project(s.camera);
        el.style.display = focusPlace || !o.onPlace ? 'none' : '';
        el.style.transform = `translate(${Math.round(((v.x + 1) / 2) * W)}px, ${Math.round((1 - (v.y + 1) / 2) * H)}px) translate(-50%, -50%)`;
      }
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [ready]);

  /* 건물 누르기 */
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const pick = (e: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }): PlaceId | null => {
    const s = stage.current;
    if (!s?.town) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, s.camera);
    const hit = ray.intersectObjects(s.town.hits, false)[0];
    const id = hit?.object.userData.place as PlaceId | undefined;
    return id && openSet.has(id) ? id : null;
  };
  const interactive = !!p.onPlace && !p.focus;
  const [pointer, setPointer] = useState(false);

  return (
    <div className={`gu-town-map gu-town3d ${p.focus ? 'focus' : ''}`} ref={boxRef}>
      <canvas ref={canvasRef} className={`gu-town3d-canvas ${pointer ? 'tappable' : ''}`}
        role="img" aria-label={`3D 마을 — ${p.season}, ${sky === 'night' ? '밤' : sky === 'dusk' ? '저녁' : '낮'}`}
        onPointerDown={interactive ? (e) => {
          drag.current = { x: e.clientX, y: e.clientY, px: pan.current.x, pz: pan.current.z, moved: false };
          dragged.current = false;
        } : undefined}
        onPointerMove={interactive ? (e) => {
          const d = drag.current;
          if (d && (e.buttons & 1 || e.pointerType !== 'mouse')) {
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) > 7) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
            if (d.moved) {
              /* 손가락을 따라 땅이 움직이게 — 화면 폭 = 약 18칸 */
              const per = 18 / e.currentTarget.clientWidth;
              pan.current.x = THREE.MathUtils.clamp(d.px - dx * per, -30, 30);
              pan.current.z = THREE.MathUtils.clamp(d.pz - dy * per * 1.35, -36, 36);
              /* 마을 밖으로 끌려가지 않게 아이 기준으로 묶는다 */
              const kp = kid.current.pos;
              pan.current.x = THREE.MathUtils.clamp(kp.x + pan.current.x, -12, 14) - kp.x;
              pan.current.z = THREE.MathUtils.clamp(kp.z + pan.current.z, -16, 16) - kp.z;
              hover.current = null;
              setPointer(false);
              return;
            }
          }
          const id = pick(e);
          hover.current = id;
          setPointer(!!id);
        } : undefined}
        onPointerUp={() => { if (drag.current?.moved) dragged.current = true; drag.current = null; }}
        onPointerLeave={() => { hover.current = null; setPointer(false); }}
        onClick={interactive ? (e) => { if (dragged.current) { dragged.current = false; return; } const id = pick(e); if (id) p.onPlace?.(id); } : undefined} />
      {PLACES.map((pl) => {
        const open = openSet.has(pl.id);
        return (
          <button key={pl.id} type="button" tabIndex={-1} aria-hidden="true" ref={(el) => { signRefs.current[pl.id] = el; }}
            className={`gu-map-sign gu-sign3d ${open ? '' : 'closed'}`} style={{ display: 'none' }}
            onClick={() => open && interactive && p.onPlace?.(pl.id)}>
            {open ? <>{pl.emoji} {p.labels[pl.id] ?? pl.name}</> : <>🚧 {gradeLabel(pl.from)}</>}
          </button>
        );
      })}
      {DISTRICTS.map((d) => (
        <span key={d.id} ref={(el) => { distRefs.current[d.id] = el; }} className="gu-map-district gu-district3d" style={{ ['--pc' as string]: d.color }}>
          {d.emoji}<b>{d.name}</b>
        </span>
      ))}
    </div>
  );
}
