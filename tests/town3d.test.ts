import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PLACES } from '../src/data';
import { poseOf } from '../src/town3d/act';
import { bake, markFlat, markLive, markShared } from '../src/town3d/bake';
import { Lane, carPos, drive } from '../src/town3d/traffic';

const flat = (c: string) => markFlat(new THREE.MeshLambertMaterial({ color: c }));
const cube = (m: THREE.Material, x: number, y = 0.5) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  o.position.set(x, y, 0);
  return o;
};
const meshes = (g: THREE.Object3D) => { const out: THREE.Mesh[] = []; g.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };

describe('메시 합치기', () => {
  it('단색 조각은 한 덩어리가 되고 크기는 그대로다', () => {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.set(3, 0, 0);
    inner.scale.setScalar(2);
    inner.add(cube(flat('#ff0000'), 0));
    g.add(cube(flat('#00ff00'), 0), inner);
    const before = new THREE.Box3().setFromObject(g);
    bake(g);
    const after = new THREE.Box3().setFromObject(g);
    expect(meshes(g)).toHaveLength(1);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-5);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-5);
    expect(meshes(g)[0].geometry.getAttribute('position').count).toBe(72);
  });

  it('부모가 옮겨져 있어도 자리가 어긋나지 않는다', () => {
    const outer = new THREE.Group();
    outer.position.set(10, 0, 5);
    const g = new THREE.Group();
    g.position.set(1, 0, 0);
    outer.add(g);
    g.add(cube(flat('#ffffff'), 0));
    const before = new THREE.Box3().setFromObject(outer);
    bake(g);
    expect(new THREE.Box3().setFromObject(outer).min.distanceTo(before.min)).toBeLessThan(1e-5);
  });

  it('움직이는 물체와 표시 없는 재료는 그대로 둔다', () => {
    const g = new THREE.Group();
    const gear = markLive(cube(flat('#ffff00'), 2));
    const lamp = markShared(new THREE.MeshLambertMaterial());
    const plain = cube(new THREE.MeshBasicMaterial(), 6);
    g.add(cube(flat('#ffffff'), 0), gear, cube(lamp, 4), cube(lamp, 5), plain);
    bake(g);
    expect(gear.parent).toBe(g);
    expect(plain.parent).toBe(g);
    expect(meshes(g)).toHaveLength(4);
    expect(meshes(g).filter((m) => m.material === lamp)).toHaveLength(1);
  });

  it('눈은 위를 보는 면에만 쌓인다', () => {
    const g = new THREE.Group();
    g.add(cube(flat('#400000'), 0, 2));
    bake(g, { snow: true });
    const geo = meshes(g)[0].geometry;
    const n = geo.getAttribute('normal');
    const c = geo.getAttribute('color');
    for (let i = 0; i < n.count; i++) expect(c.getZ(i) > 0.5).toBe(n.getY(i) > 0.5);
  });
});

describe('자동차', () => {
  const car = (at: number, speed = 2, o: Partial<Lane> = {}): Lane => ({ axis: 'x', lane: 0, dir: 1, min: -20, max: 20, speed, at, length: 1, ...o });
  const far = { x: 0, z: 99 };

  it('같은 차로의 빠른 차가 앞차를 뚫고 지나가지 않는다', () => {
    const cars = [car(0.1, 4), car(0.3, 1)];
    for (let i = 0; i < 3000; i++) {
      drive(cars, 1 / 30, far);
      const d = Math.abs(carPos(cars[0]) - carPos(cars[1]));
      expect(Math.min(d, 40 - d)).toBeGreaterThan(1.5);
    }
  });

  it('사람 앞에서 멈추고, 코앞이면 물러서고, 비키면 다시 간다', () => {
    for (const dir of [1, -1] as const) {
      const c = car(0.5, 2, { dir });
      const start = carPos(c);
      const kid = { x: start + dir * 0.4, z: 0 };
      for (let i = 0; i < 200; i++) drive([c], 1 / 30, kid);
      expect((kid.x - carPos(c)) * dir).toBeGreaterThan(1.4);
      const held = c.at;
      for (let i = 0; i < 30; i++) drive([c], 1 / 30, far);
      expect(c.at).toBeGreaterThan(held);
    }
  });
});

describe('장소 화면의 자동차', () => {
  it('옆 차선 차도 아이 앞에 서지 않고 멀찍이 기다린다', () => {
    const c: Lane = { axis: 'x', lane: 1, dir: 1, min: -10, max: 10, speed: 3, at: 0, length: 1 };
    for (let i = 0; i < 300; i++) drive([c], 1 / 30, { x: 0, z: 0 }, 1.7);
    expect(carPos(c)).toBeLessThan(-1.5);
    for (let i = 0; i < 60; i++) drive([c], 1 / 30, { x: 0, z: 0 });
    expect(carPos(c)).toBeGreaterThan(0);
  });
});

describe('활동 연기', () => {
  it('모든 활동에 몸짓이 있다', () => {
    const ids = PLACES.flatMap((p) => p.stages.flatMap((st) => st.acts.map((a) => a.id)));
    expect(ids.filter((id) => !poseOf(id))).toEqual([]);
  });
});
