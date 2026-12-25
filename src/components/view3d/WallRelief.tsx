import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { LOUVER, WAINSCOT, louverRects, wainscotPlan, type WallRect } from '../../lib/wallRelief';
import { M } from './coords';
import { strip, ring } from './moulding';
import { useGeometry } from './pieces';

/** 벽면에서 진짜로 튀어나오는 마감: 템바보드 루버 · 웨인스코팅 몰딩. 카메라가 벽 밖에 있으면 벽과 함께 숨음 */

/** 반원 루버 하나 (폭·높이 1, 튀어나온 두께 1). 자리마다 폭·높이만 바꿔 놓음 */
const SEGMENTS = 12;
let louver: BufferGeometry | null = null;
function louverGeometry(): BufferGeometry {
  if (louver) return louver;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const n = new Vector3();
  const half = LOUVER.fill / 2;
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = Math.PI * (1 - i / SEGMENTS);
    n.set(Math.cos(a) / half, 0, Math.sin(a)).normalize();
    for (const y of [0, 1]) {
      position.push(0.5 + half * Math.cos(a), y, Math.sin(a));
      normal.push(n.x, n.y, n.z);
    }
    if (i < SEGMENTS) {
      const k = i * 2;
      index.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }
  louver = new BufferGeometry();
  louver.setAttribute('position', new Float32BufferAttribute(position, 3));
  louver.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  louver.setAttribute('uv', new Float32BufferAttribute(new Array((SEGMENTS + 1) * 4).fill(0), 2));
  louver.setIndex(index);
  return louver;
}

/**
 * 루버 재질의 무늬 좌표를 벽 위의 자리(m)에서 바로 구해, 한 형상을 나눠 써도 루버마다 다른 나뭇결이 이어지게 함.
 * (실사 렌더는 expandInstances 가 같은 좌표를 만들어 줌)
 */
export function asLouver(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      /* glsl */ `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 onWall = vec3( ( instanceMatrix * vec4( position, 1.0 ) ).xy, 1.0 );
        #ifdef USE_MAP
          vMapUv = ( mapTransform * onWall ).xy;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = ( normalMapTransform * onWall ).xy;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = ( roughnessMapTransform * onWall ).xy;
        #endif
      #endif`,
    );
  };
  material.customProgramCacheKey = () => 'louver';
  return material;
}

const place = new Matrix4();

function fillLouvers(mesh: InstancedMesh, rects: WallRect[]) {
  rects.forEach((r, i) => {
    place.makeScale(M(r.u1 - r.u0), M(r.v1 - r.v0), M(LOUVER.depth)).setPosition(M(r.u0), M(r.v0), 0);
    mesh.setMatrixAt(i, place);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.computeBoundingBox();
}

/** 셰이더를 미리 준비할 때 쓰는 루버 한 개 */
export function sampleLouver(material: MeshStandardMaterial): InstancedMesh {
  const mesh = new InstancedMesh(louverGeometry(), asLouver(material), 1);
  fillLouvers(mesh, [{ u0: 0, u1: 1, v0: 0, v1: 1 }]);
  return mesh;
}

/** 템바보드: 벽 한 면의 루버를 한 번에 그림 */
export function Louvers({ length, height, holes, material }: { length: number; height: number; holes: WallRect[]; material: MeshStandardMaterial }) {
  const key = holes.map((h) => `${h.u0},${h.u1},${h.v0},${h.v1}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 구멍 자리가 같으면 다시 계산하지 않음
  const rects = useMemo(() => louverRects(length, height, holes), [length, height, key]);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (ref.current) fillLouvers(ref.current, rects);
  }, [rects]);
  return <instancedMesh key={rects.length} ref={ref} args={[louverGeometry(), material, rects.length]} dispose={null} receiveShadow onUpdate={(m) => fillLouvers(m, rects)} />;
}

/** 허리선 단면: 위아래가 둥글게 물러난 몰딩 */
const RAIL = ((): [number, number][] => {
  const [h, d] = [M(WAINSCOT.railWidth) / 2, M(WAINSCOT.railDepth)];
  const y = M(WAINSCOT.rail);
  return [
    [0, y + h],
    [d * 0.8, y + h],
    [d, y + h - 0.003],
    [d, y + h - 0.01],
    [d * 0.72, y + h - 0.016],
    [d * 0.55, y + h - 0.026],
    [d * 0.5, y - h + 0.01],
    [d * 0.36, y - h + 0.003],
    [d * 0.2, y - h],
    [0, y - h],
  ];
})();

/** 사각 몰딩 단면: 바깥은 완만하게 오르고 안쪽으로 물결치듯 내려감 */
const FRAME = ((): [number, number][] => {
  const [w, d] = [M(WAINSCOT.molding), M(WAINSCOT.depth)];
  return [
    [0, 0],
    [0.0015, d * 0.55],
    [w * 0.16, d * 0.62],
    [w * 0.24, d],
    [w * 0.42, d],
    [w * 0.52, d * 0.82],
    [w * 0.64, d * 0.45],
    [w * 0.8, d * 0.32],
    [w * 0.97, d * 0.3],
    [w, 0],
  ];
})();

function Frame({ rect: r, material }: { rect: WallRect; material: MeshStandardMaterial }) {
  const geometry = useGeometry(() => ring(M(r.u0), M(r.u1), M(r.v0), M(r.v1), FRAME), [r.u0, r.u1, r.v0, r.v1]);
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

function Rail({ from, to, material }: { from: number; to: number; material: MeshStandardMaterial }) {
  const geometry = useGeometry(() => strip(M(from), M(to), RAIL), [from, to]);
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/** 웨인스코팅: 허리선 + 위아래 사각 몰딩. 벽과 같은 재질이라 Merged 안에서 한 덩어리로 그려짐 */
export function Wainscot({ length, height, holes, material }: { length: number; height: number; holes: WallRect[]; material: MeshStandardMaterial }) {
  const { frames, rails } = wainscotPlan(length, height, holes);
  return (
    <>
      {frames.map((r) => (
        <Frame key={`${r.u0},${r.v0}`} rect={r} material={material} />
      ))}
      {rails.map(([a, b]) => (
        <Rail key={a} from={a} to={b} material={material} />
      ))}
    </>
  );
}

/** 공유 형상을 쓰는 InstancedMesh 를 낱개 메시와 똑같은 형상 하나로 펼침 (실사 렌더용) */
export function expandInstances(mesh: InstancedMesh): BufferGeometry {
  const { position, normal } = mesh.geometry.attributes;
  const source = mesh.geometry.index!;
  const n = position.count;
  const [p, q, uv] = [new Float32Array(mesh.count * n * 3), new Float32Array(mesh.count * n * 3), new Float32Array(mesh.count * n * 2)];
  const index = new Uint32Array(mesh.count * source.count);
  const m = new Matrix4();
  const v = new Vector3();
  const scale = new Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    scale.setFromMatrixScale(m);
    for (let k = 0; k < n; k++) {
      const at = i * n + k;
      v.fromBufferAttribute(position, k).applyMatrix4(m).toArray(p, at * 3);
      uv.set([v.x, v.y], at * 2);
      v.fromBufferAttribute(normal, k).divide(scale).normalize().toArray(q, at * 3);
    }
    for (let k = 0; k < source.count; k++) index[i * source.count + k] = i * n + source.getX(k);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(p, 3));
  g.setAttribute('normal', new BufferAttribute(q, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** 3D 화면이 사라질 때 공유 형상도 GPU 에서 해제 */
export const useLouverCleanup = () => useEffect(() => () => louver?.dispose(), []);
