import { Vector3, type Camera, type Mesh, type Object3D, type WebGLRenderer } from 'three';

/** three 가 정렬 함수에 넘기는 그릴 것 하나 (공개 타입에 없음) */
interface Item {
  id: number;
  object: Object3D;
  groupOrder: number;
  renderOrder: number;
  material: { id: number };
  z: number;
}

const center = new Vector3();

/** 물체의 가장 먼 끝까지의 거리 (m) */
function farEnd(object: Object3D, camera: Camera): number {
  const sphere = (object as Mesh).geometry?.boundingSphere;
  if (!sphere) return 0;
  center.copy(sphere.center).applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  return sphere.radius - center.z;
}

/**
 * 불투명한 것을 가까운 것부터 그리고, 바닥·벽처럼 넓은 것은 맨 뒤로 보낸다.
 * three 는 재질 번호 순으로 그려서, 가구에 가려 보이지 않을 바닥과 벽까지 조명을 모두 계산한 뒤 그 위에 가구를 덮어 그린다.
 * 가까운 것이 먼저 있으면 가려진 자리는 계산 없이 지나가므로 그림은 같고 그래픽 장치가 할 일만 줄어든다.
 */
export function drawNearFirst(gl: WebGLRenderer, camera: Camera) {
  const keys = new Map<Object3D, number>();
  let frame = -1;
  const key = (item: Item) => {
    if (frame !== gl.info.render.frame) {
      frame = gl.info.render.frame;
      keys.clear();
    }
    let k = keys.get(item.object);
    if (k === undefined) keys.set(item.object, (k = farEnd(item.object, camera)));
    return k;
  };
  gl.setOpaqueSort(((a: Item, b: Item) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || key(a) - key(b) || a.material.id - b.material.id || a.id - b.id) as never);
}
