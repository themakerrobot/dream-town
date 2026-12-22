import * as THREE from 'three';
import { markLive } from './bake';

/** 마을 위를 도는 새 떼 — 몸통과 날개를 각각 한 번에 그린다 */
export interface Birds { obj: THREE.Group; update: (t: number) => void; dispose: () => void }

const FLOCK = [
  { r: 9, h: 6.6, a: 0 }, { r: 9.9, h: 6.9, a: -0.13 }, { r: 8.2, h: 6.8, a: -0.15 }, { r: 10.7, h: 7.2, a: -0.26 }, { r: 7.4, h: 7.0, a: -0.3 },
  { r: 14, h: 7.6, a: 2.9 }, { r: 14.9, h: 7.9, a: 2.8 }, { r: 13.2, h: 7.8, a: 2.79 },
];

export function makeBirds(): Birds {
  const obj = markLive(new THREE.Group());
  const bodyGeo = new THREE.ConeGeometry(0.09, 0.5, 5).rotateX(Math.PI / 2);
  /* 날개 — 뿌리가 원점인 세모 */
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.13, 0.5, 0, -0.08, 0, 0, -0.14], 3));
  wingGeo.computeVertexNormals();
  const bodyMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  const wingMat = new THREE.MeshLambertMaterial({ color: '#dfe6f0', side: THREE.DoubleSide });
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, FLOCK.length);
  const wings = new THREE.InstancedMesh(wingGeo, wingMat, FLOCK.length * 2);
  for (const m of [bodies, wings]) { m.frustumCulled = false; m.castShadow = true; obj.add(m); }
  const bird = new THREE.Object3D();
  const wing = new THREE.Object3D();
  bird.add(wing);
  return {
    obj,
    update: (t) => {
      FLOCK.forEach((b, i) => {
        const a = b.a + t * 0.22;
        bird.position.set(Math.cos(a) * b.r, b.h + Math.sin(t * 0.7 + i) * 0.25, Math.sin(a) * b.r * 1.3);
        /* 나아가는 쪽을 본다(타원의 접선) */
        bird.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a) * 1.3), 0);
        /* 몇 번 퍼덕이고 미끄러지듯 난다 */
        const flap = Math.sin(t * 11 + i) * 0.7 * Math.max(0.12, Math.sin(t * 0.8 + i * 0.9));
        for (const s of [0, 1]) {
          wing.rotation.set(0, 0, s ? -flap : flap);
          wing.scale.set(s ? -1 : 1, 1, 1);
          bird.updateMatrixWorld(true);
          wings.setMatrixAt(i * 2 + s, wing.matrixWorld);
        }
        bodies.setMatrixAt(i, bird.matrixWorld);
      });
      bodies.instanceMatrix.needsUpdate = true;
      wings.instanceMatrix.needsUpdate = true;
    },
    dispose: () => { bodyGeo.dispose(); wingGeo.dispose(); bodyMat.dispose(); wingMat.dispose(); bodies.dispose(); wings.dispose(); },
  };
}
