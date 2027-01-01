import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Mesh, Vector3, type Group, type Material, type Object3D } from 'three';
import { holdGeometry, sharedGeometry } from './geometryPool';

type Part = Mesh<BufferGeometry, Material>;
interface Item {
  mesh: Part;
  /** 묶음 기준 위치·회전·크기 */
  matrix: Matrix4;
}

/** 합쳐져서 숨겨 둔 원본 메시 */
const hidden = new WeakSet<Object3D>();

/** 합칠 수 있는 메시만 모음: 자식 없는 단일 재질. 반투명은 그리는 순서가 중요하므로 재질에 표시(userData.merge)한 것만 */
function collect(parent: Object3D, matrix: Matrix4, out: Item[]) {
  for (const o of parent.children) {
    o.updateMatrix();
    const local = new Matrix4().multiplyMatrices(matrix, o.matrix);
    const { material } = o as Part;
    if (o instanceof Mesh && !o.children.length && !Array.isArray(material) && (o.visible || hidden.has(o)) && (!material.transparent || material.userData.merge)) {
      out.push({ mesh: o as Part, matrix: local });
    }
    collect(o, local, out);
  }
}

function mergeGeometry(items: Item[]): BufferGeometry {
  const size = (g: BufferGeometry) => g.attributes.position.count;
  const verts = items.reduce((n, { mesh }) => n + size(mesh.geometry), 0);
  const corners = items.reduce((n, { mesh }) => n + (mesh.geometry.index?.count ?? size(mesh.geometry)), 0);
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  // 틈새 그늘(shaderTuning 6번)은 적어 둔 부재가 있을 때만. 없는 부재는 0 = 트인 자리
  const shade = items.some(({ mesh }) => mesh.geometry.attributes.shade) ? new Float32Array(verts) : null;
  const index = verts > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const v = new Vector3();
  const normalMatrix = new Matrix3();
  let first = 0;
  let k = 0;
  for (const { mesh, matrix } of items) {
    const { index: idx, attributes: a } = mesh.geometry;
    const n = a.position.count;
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(matrix).toArray(position, (first + i) * 3);
      v.fromBufferAttribute(a.normal, i).applyNormalMatrix(normalMatrix).toArray(normal, (first + i) * 3);
    }
    if (a.uv) uv.set(a.uv.array, first * 2);
    if (a.shade) shade?.set(a.shade.array, first);
    // 좌우가 뒤집힌(음수 배율) 메시는 면의 앞뒤가 유지되도록 꼭짓점 순서를 바꿈
    const [q, r] = matrix.determinant() < 0 ? [2, 1] : [1, 2];
    const count = idx?.count ?? n;
    for (let i = 0; i < count; i += 3) for (const c of [0, q, r]) index[k++] = first + (idx ? idx.getX(i + c) : i + c);
    first += n;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  if (shade) g.setAttribute('shade', new BufferAttribute(shade, 1));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

/** 긴 글을 짧은 이름으로 (53비트) */
function digest(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${b >>> 0}.${a >>> 0}.${text.length}`;
}

/** 같은 부재를 같은 자리에 합친 것의 이름 */
const keyOf = (items: Item[]) => `merged|${digest(items.map(({ mesh, matrix }) => `${mesh.geometry.uuid}:${matrix.elements.map((v) => Math.round(v * 1e6)).join()}`).join('|'))}`;

/**
 * 하위 메시를 재질별로 한 덩어리로 합쳐 그린다. (가구 한 점의 부재 수십 개 → 재질 수만큼만 그려 CPU 부담 감소)
 * 원본 메시는 숨긴 채 남겨 두므로 치수 연동과 클릭 판정은 그대로이고, 부재의 형상·위치·재질이 바뀌면 다시 합친다.
 * 하위 부재는 이 컴포넌트가 함께 다시 렌더될 때만 바뀌어야 한다. (혼자 바뀌는 부재는 자기만의 재질을 쓰면 합쳐지지 않음)
 * 크기가 같은 가구를 여러 개 놓으면 합친 덩어리도 한 벌만 만들어 나눠 쓴다.
 */
export function Merged({ children }: { children: ReactNode }) {
  const source = useRef<Group>(null);
  const target = useRef<Group>(null);
  const signature = useRef('');

  useLayoutEffect(() => {
    if (!source.current || !target.current) return;
    const items: Item[] = [];
    collect(source.current, new Matrix4(), items);
    const next = items.map(({ mesh: m, matrix }) => [m.geometry.uuid, m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, ...matrix.elements].join()).join('|');
    if (next === signature.current) return;
    signature.current = next;

    clear(target.current);
    const groups = new Map<string, Item[]>();
    for (const item of items) {
      const { material, castShadow, receiveShadow, renderOrder, layers } = item.mesh;
      const key = [material.uuid, castShadow, receiveShadow, renderOrder, layers.mask].join();
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const list of groups.values()) {
      const alone = list.length === 1;
      for (const { mesh } of list) {
        mesh.visible = alone;
        if (alone) hidden.delete(mesh);
        else hidden.add(mesh);
      }
      if (alone) continue;
      const [{ mesh }] = list;
      const key = keyOf(list);
      const geometry = sharedGeometry(key, () => mergeGeometry(list));
      const merged = new Mesh(geometry, mesh.material);
      merged.userData.release = holdGeometry(key, geometry);
      merged.castShadow = mesh.castShadow;
      merged.receiveShadow = mesh.receiveShadow;
      merged.renderOrder = mesh.renderOrder;
      merged.layers.mask = mesh.layers.mask;
      merged.raycast = () => {}; // 클릭 판정은 원본 메시가 맡음
      target.current.add(merged);
    }
  });

  useLayoutEffect(() => {
    const from = source.current;
    const to = target.current;
    return () => {
      signature.current = '';
      if (to) clear(to);
      from?.traverse((o) => {
        if (hidden.delete(o)) o.visible = true;
      });
    };
  }, []);

  return (
    <>
      <group ref={source}>{children}</group>
      <group ref={target} />
    </>
  );
}

function clear(group: Group) {
  for (const o of [...group.children]) {
    group.remove(o);
    (o.userData.release as () => void)();
  }
}
