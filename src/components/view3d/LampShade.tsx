import { BufferGeometry, Float32BufferAttribute, Vector3, type Material } from 'three';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { WIDE } from './pieces';

/** 주름갓의 주름 하나 폭 · 주름이 들고 나는 깊이 (m) */
const PLEAT = 0.021;
const FOLD = 0.0017;

/**
 * 스탠드 갓: 위아래가 트인 천 통. 매끈한 갓은 위아래 단을 접어 박은 두께가 살짝 나오고,
 * 주름갓은 촘촘한 세로 주름이 잡힘. UV 는 둘레·높이를 0~1 로 두어 전구 높이가 가장 밝은 빛 무늬(lampShadeTexture)와 맞춤
 */
function shadeGeometry(top: number, bottom: number, height: number, pleated: boolean): BufferGeometry {
  const pleats = Math.round((Math.PI * (top + bottom)) / PLEAT);
  const seg = pleated ? pleats * 4 : WIDE;
  // [위에서 아래로 0~1, 단의 두께]
  const rows: [number, number][] = pleated ? [[0, 0], [0.5, 0], [1, 0]] : [[0, 0.0016], [0.042, 0.0016], [0.05, 0], [0.5, 0], [0.95, 0], [0.958, 0.0016], [1, 0.0016]];
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  rows.forEach(([t, hem], j) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const wave = pleated ? Math.cos((i / 4) * Math.PI * 2) : 0;
      const r = top + (bottom - top) * t + hem + wave * FOLD;
      position.push(Math.sin(a) * r, (0.5 - t) * height, Math.cos(a) * r);
      // 겹쳐 접힌 골은 빛이 덜 새어 나옴: 빛 무늬의 어두운 위쪽을 조금 끌어다 씀
      uv.push(i / seg, 1 - t * (1 - 0.13 * (1 - wave)));
      if (!i || !j) continue;
      const q = j * (seg + 1) + i;
      const p = q - seg - 1;
      index.push(p - 1, q - 1, q, p - 1, q, p);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 한 바퀴 돌아 만나는 자리의 음영이 이어지도록
  const n = g.attributes.normal;
  for (let j = 0; j < rows.length; j++) {
    const [a, b] = [j * (seg + 1), j * (seg + 1) + seg];
    const v = new Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    for (const k of [a, b]) n.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}

/** 스탠드 갓 (원점 = 갓 가운데). 재질은 켜고 끌 때 혼자 밝아져야 해서 스탠드마다 따로 받음 */
export function LampShade({ top, bottom, height, pleated = false, position, material }: { top: number; bottom: number; height: number; pleated?: boolean; position: V3; material: Material }) {
  const geometry = useSharedGeometry(`shade|${top}|${bottom}|${height}|${pleated}`, () => shadeGeometry(top, bottom, height, pleated));
  return <mesh geometry={geometry} position={position} material={material} castShadow />;
}
