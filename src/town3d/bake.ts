import * as THREE from 'three';

/**
 * 메시 합치기 — 마을은 작은 상자 수천 개로 되어 있어 그대로 그리면 그리기 호출이 천 번 가까이 된다.
 * 움직이지 않는 조각을 재료별로 한 덩어리로 굽는다. 단색 재료는 색을 꼭짓점에 넣어 모두 한 재료로 모은다.
 */

/** 구운 단색 조각이 함께 쓰는 재료 */
export const BAKED = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/** 단색 재료로 표시 — 구울 때 색이 꼭짓점으로 옮겨 간다 */
export function markFlat<M extends THREE.Material>(m: M): M { m.userData.bake = 'flat'; return m; }
/** 재료를 그대로 두고 모양만 합치는 재료(창문·전구처럼 밝기가 바뀌는 것) */
export function markShared<M extends THREE.Material>(m: M): M { m.userData.bake = 'shared'; return m; }
/** 따로 움직이는 물체 — 부모를 구울 때 건드리지 않는다 */
export function markLive<O extends THREE.Object3D>(o: O): O { o.userData.live = true; return o; }

export interface BakeOpts {
  /** 땅에 닿는 벽 아래를 살짝 어둡게 */
  ground?: boolean;
  /** 위를 보는 면에 눈을 쌓는다 */
  snow?: boolean;
}

interface Bucket { material: THREE.Material; flat: boolean; cast: boolean; receive: boolean; pos: number[]; nor: number[]; col: number[] }

/** root 아래의 고정된 메시를 합친다. 겉모습은 그대로고 메시 수만 준다 */
export function bake<O extends THREE.Object3D>(root: O, opts: BakeOpts = {}): O {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();
  const done: THREE.Mesh[] = [];
  const m4 = new THREE.Matrix4();
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const e1 = new THREE.Vector3();
  const n = new THREE.Vector3();

  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) if (!c.userData.live) visit(c);
    const mesh = o as THREE.Mesh;
    if (o === root || !mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material)) return;
    const kind = mesh.material.userData.bake as string | undefined;
    if (!kind) return;
    const flat = kind === 'flat';
    const key = `${flat ? 'flat' : mesh.material.uuid}|${mesh.castShadow}|${mesh.receiveShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, b = { material: flat ? BAKED : mesh.material, flat, cast: mesh.castShadow, receive: mesh.receiveShadow, pos: [], nor: [], col: [] });
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    const at = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const count = index ? index.count : at.count;
    const color = flat ? (mesh.material as THREE.MeshLambertMaterial).color : null;
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(m4);
      n.subVectors(p[1], p[0]).cross(e1.subVectors(p[2], p[0])).normalize();
      for (const v of p) {
        b.pos.push(v.x, v.y, v.z);
        b.nor.push(n.x, n.y, n.z);
        if (!color) continue;
        let { r, g, b: bl } = color;
        if (opts.ground && n.y < 0.5 && v.y < 0.6) { const k = 0.74 + 0.26 * Math.max(0, v.y / 0.6); r *= k; g *= k; bl *= k; }
        if (opts.snow && n.y > 0.5) { const k = v.y < 0.2 ? 0.45 : 0.88; r += (0.86 - r) * k; g += (0.91 - g) * k; bl += (0.97 - bl) * k; }
        b.col.push(r, g, bl);
      }
    }
    done.push(mesh);
  };
  visit(root);
  for (const m of done) m.parent?.remove(m);
  for (const b of buckets.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    if (b.flat) geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    root.add(mesh);
  }
  return root;
}
