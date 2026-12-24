import { useEffect, useMemo } from 'react';
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Quaternion, Shape, Vector2, Vector3, type Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor, toneColor } from '../../lib/colors';
import { beddingMat, ceramicMat, fabricMat, metalMat, paintMat, plasticMat, screenMat } from './materials';
import { RBox, type V3 } from './parts';
import { SoftBox } from './soft';

/** 여러 가구 모델이 함께 쓰는 부재. 치수는 모두 m, UV 도 미터 단위라 크기를 바꿔도 무늬가 늘어나지 않는다. */

const UP = new Vector3(0, 1, 0);

/** 형상을 만들고 언마운트·치수 변경 때 GPU 메모리에서 해제. deps = 형상을 정하는 값 */
export function useGeometry(make: () => BufferGeometry, deps: unknown[]) {
  const geo = useMemo(make, deps);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

interface PartProps {
  material: Material;
  position?: V3;
  rotation?: V3;
  castShadow?: boolean;
}

/** 두 점을 잇는 둥근 봉 (파이프·다리). r2 를 주면 끝이 가늘어짐 */
export function Rod({ from, to, r, r2 = r, seg = 12, material }: { from: V3; to: V3; r: number; r2?: number; seg?: number; material: Material }) {
  const a = new Vector3(...from);
  const dir = new Vector3(...to).sub(a);
  const len = dir.length();
  const mid = a.addScaledVector(dir, 0.5);
  const quat = new Quaternion().setFromUnitVectors(UP, dir.normalize());
  return (
    <mesh position={mid} quaternion={quat} material={material} castShadow receiveShadow>
      <cylinderGeometry args={[r2, r, len, seg]} />
    </mesh>
  );
}

/** 축을 중심으로 돌려 깎은 형상 (원형 상판·화분·받침). profile = [반지름, 높이], 바닥 중심에서 바깥을 돌아 윗면 중심까지 */
export function Turned({ profile, seg = 36, ...part }: { profile: [number, number][]; seg?: number } & PartProps) {
  const geo = useGeometry(() => {
    const g = new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      seg,
    );
    // LatheGeometry 는 끝점(윗면 중심)의 법선 길이를 1로 맞추지 않음
    g.normalizeNormals();
    const { position: p, normal: n, uv } = g.attributes;
    const max = Math.max(...profile.map(([r]) => r));
    // 윗면·바닥은 위에서 본 좌표, 옆면은 둘레 길이로 무늬를 입힘
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > 0.7) uv.setXY(i, p.getX(i), p.getZ(i));
      else uv.setXY(i, uv.getX(i) * Math.PI * 2 * max, p.getY(i));
    }
    return g;
  }, [profile.flat().join(), seg]);
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 모서리를 살짝 굴린 원판 단면 (Turned 용) */
export const discProfile = (r: number, y0: number, y1: number, edge = 0.004): [number, number][] => [
  [0, y0],
  [r - edge - 0.001, y0],
  [r - edge, y0],
  [r, y0 + edge],
  [r, y1 - edge],
  [r - edge, y1],
  [r - edge - 0.001, y1],
  [0, y1],
];

interface SlabProps extends PartProps {
  /** 가로 · 세로 · 두께 */
  size: V3;
  /** 모서리 반지름. top 을 주면 위쪽(세운 판) 모서리만 따로 */
  corner: number;
  top?: number;
  /** 세운 판: 가로 = x, 세로 = y, 두께 = z. 기본은 눕힌 판(두께 = y) */
  upright?: boolean;
}

/** 위에서 본 모서리가 둥근 판 (좌식 테이블 상판·거울) */
export function Slab({ size: [w, d, t], corner, top = corner, upright = false, ...part }: SlabProps) {
  const geo = useGeometry(() => {
    const b = Math.min(0.004, t * 0.3);
    const [hw, hd] = [w / 2 - b, d / 2 - b];
    const lo = Math.max(0.001, Math.min(corner, hw - 0.001, hd - 0.001));
    const hi = Math.max(0.001, Math.min(top, hw - 0.001, hd * 2 - lo - 0.001));
    const s = new Shape();
    s.moveTo(-hw + lo, -hd);
    s.lineTo(hw - lo, -hd);
    s.absarc(hw - lo, -hd + lo, lo, -Math.PI / 2, 0, false);
    s.lineTo(hw, hd - hi);
    s.absarc(hw - hi, hd - hi, hi, 0, Math.PI / 2, false);
    s.lineTo(-hw + hi, hd);
    s.absarc(-hw + hi, hd - hi, hi, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -hd + lo);
    s.absarc(-hw + lo, -hd + lo, lo, Math.PI, Math.PI * 1.5, false);
    const g = new ExtrudeGeometry(s, { depth: t - b * 2, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, b - t / 2);
    if (!upright) g.rotateX(-Math.PI / 2);
    return g;
  }, [w, d, t, corner, top, upright]);
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

export interface Ring {
  /** 단면 중심 */
  c: V3;
  /** 가로·세로 반지름 */
  a: number;
  b: number;
  /** 옷자락 주름 깊이 (반지름에 대한 비율) */
  fold?: number;
}

/** 높이마다 다른 타원 단면을 위에서 아래로 이어 만든 부드러운 통 (옷 몸판·소매). 단면은 수평으로 눕힘 */
export function loftGeometry(rings: Ring[], seg = 28, folds = 7): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  rings.forEach(({ c, a, b, fold = 0 }, j) => {
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const k = 1 + fold * Math.cos(folds * t + 0.7);
      position.push(c[0] + a * Math.cos(t) * (1 + fold * 0.15 * Math.sin(t * 3)), c[1], c[2] + b * Math.sin(t) * k);
      uv.push((i / seg) * 2 * (a + b), c[1]);
      if (!j || i === seg) continue;
      const q = j * (seg + 1) + i;
      const p = q - seg - 1;
      index.push(p, p + 1, q, p + 1, q + 1, q);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 통이 닫히는 자리의 음영이 이어지도록 첫 줄과 끝 줄의 법선을 평균
  const n = g.attributes.normal;
  for (let j = 0; j < rings.length; j++) {
    const p = j * (seg + 1);
    const q = p + seg;
    const v = new Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z);
    n.setXYZ(q, v.x, v.y, v.z);
  }
  return g;
}

/* ---------- 침구 ---------- */

const DUVET = FURNITURE_CATALOG.bed.tint as string;

/** 매트리스 + 베개 + 이불 (침대·저상형 매트리스 공통). 머리맡 = -z, top = 매트리스 윗면 높이 */
export function Bedding({ w, d, top, thick, duvet, runner = false }: { w: number; d: number; top: number; thick: number; duvet?: string; runner?: boolean }) {
  const bottom = top - thick;
  const mW = w - 0.05;
  const mD = d - 0.07;
  // 이불은 베개 아래에서 시작해 발치까지 (침대 길이에 맞춰 늘어남, 접힌 폭·늘어지는 길이는 실제 치수 유지)
  const start = -d / 2 + 0.56;
  const end = d / 2 + 0.012;
  // 침대 프레임 바깥으로 4cm 더 늘어져, 이불과 프레임 사이로 틈이 보이지 않게
  const drape = Math.min(0.24, thick + 0.02);
  const width = w + 0.03;
  const loft = 0.045;
  const runnerDrape = Math.min(0.15, drape - 0.02);
  const lining = beddingMat(duvet ? mixColor(duvet, '#f4f1ea', 0.78) : '#f4f1ea');
  // 싱글·슈퍼싱글은 베개 1개, 퀸(125cm 이상)부터 2개. 베개 자체는 실제 크기(최대 66cm)를 넘지 않음
  const pillows = w >= 1.25 ? 2 : 1;
  const pw = Math.min(0.66, (w - 0.14) / pillows - 0.03);
  // 위에 겹친 안감·블랭킷은 이불의 주름을 그대로 타고 덮임
  const quilt = { puff: 0.026, wrinkle: 0.009, billow: 0.021, seed: 2.4 };
  const middle = (start + end) / 2;
  const onQuilt = (z: number, lift: number) => ({ ...quilt, w: width, h: drape + loft, d: end - start, dz: z - middle, lift });

  return (
    <>
      {/* 둥근 매트리스 + 둘레 파이핑 */}
      <SoftBox args={[mW, thick, mD]} radius={0.055} puff={0.006} position={[0, bottom + thick / 2, 0.02]} material={beddingMat('#f4f1ea')} />
      {[0.028, thick - 0.028].map((y) => (
        <RBox key={y} args={[mW + 0.006, 0.008, mD + 0.006]} radius={0.0035} position={[0, bottom + y, 0.02]} material={beddingMat('#e3ddd2')} castShadow={false} />
      ))}
      {/* 베개: 가운데가 볼록하고 네 귀가 얇은 솜 베개 */}
      {Array.from({ length: pillows }, (_, i) => {
        const side = pillows === 1 ? 0 : i === 0 ? -1 : 1;
        return (
          <SoftBox
            key={i}
            args={[pw, 0.19, 0.43]}
            radius={0.07}
            pillow
            wrinkle={0.009}
            cell={0.028}
            seed={i * 2.7 + 1}
            position={[side * (pw / 2 + 0.02), top + 0.08, -d / 2 + 0.31]}
            rotation={[0.2, side * -0.04, 0]}
            material={beddingMat('#fbfaf6')}
          />
        );
      })}
      {/* 이불: 매트리스를 감싸며 양옆·발치로 늘어지고, 끝단은 잔잔하게 물결침 */}
      <SoftBox
        args={[width, drape + loft, end - start]}
        radius={0.05}
        {...quilt}
        drape={0.017}
        cell={0.03}
        position={[0, top + loft - (drape + loft) / 2, middle]}
        material={beddingMat(duvet ?? DUVET)}
      />
      {/* 머리맡에서 한 번 접어 넘긴 이불 안감 (두 겹) */}
      <SoftBox args={[width + 0.014, drape * 0.8 + loft, 0.3]} radius={0.03} wrinkle={0.003} drape={0.017} seed={5.1} cell={0.03} over={onQuilt(start + 0.13, 0.012)} position={[0, top + loft + 0.012 - (drape * 0.8 + loft) / 2, start + 0.13]} material={lining} />
      <SoftBox args={[width - 0.03, 0.034, 0.17]} radius={0.016} puff={0.006} wrinkle={0.004} seed={7.7} cell={0.03} over={onQuilt(start + 0.075, 0.033)} position={[0, top + loft + 0.016, start + 0.075]} material={lining} />
      {/* 발치 블랭킷(러너) */}
      {runner && (
        <SoftBox
          args={[width + 0.018, runnerDrape + loft + 0.02, 0.4]}
          radius={0.03}
          puff={0.004}
          wrinkle={0.003}
          drape={0.017}
          seed={3.6}
          cell={0.03}
          over={onQuilt(d / 2 - 0.36, 0.02)}
          position={[0, top + loft + 0.02 - (runnerDrape + loft + 0.02) / 2, d / 2 - 0.36]}
          material={fabricMat(duvet ? toneColor(duvet, -0.24) : '#bd8256')}
        />
      )}
    </>
  );
}

/* ---------- 책상 소품 ---------- */

/** 모니터: 받침 + 목 + 얇은 베젤 화면 */
export function Monitor({ w, position }: { w: number; position: V3 }) {
  return (
    <group position={position}>
      <RBox args={[0.24, 0.012, 0.17]} radius={0.005} position={[0, 0.006, 0]} material={metalMat('#2b2f36')} />
      <RBox args={[0.045, 0.2, 0.025]} radius={0.008} position={[0, 0.11, -0.04]} material={metalMat('#2b2f36')} />
      <group position={[0, 0.2 + w * 0.29, -0.025]} rotation={[-0.06, 0, 0]}>
        <RBox args={[w, w * 0.58, 0.022]} radius={0.006} material={plasticMat('#1f2328', 0.45)} />
        <mesh position={[0, 0.006, 0.0115]} material={screenMat()}>
          <planeGeometry args={[w - 0.02, w * 0.58 - 0.03]} />
        </mesh>
      </group>
    </group>
  );
}

export function Keyboard({ position: [x, y, z] }: { position: V3 }) {
  return (
    <>
      <RBox args={[0.44, 0.02, 0.14]} radius={0.006} position={[x, y + 0.01, z]} material={plasticMat('#2b2f36', 0.6)} />
      <mesh position={[x, y + 0.0205, z]} material={plasticMat('#4b5563', 0.7)} receiveShadow>
        <boxGeometry args={[0.41, 0.002, 0.11]} />
      </mesh>
    </>
  );
}

/** 커피가 담긴 머그 */
export function Mug({ position, color = '#ece6dc' }: { position: V3; color?: string }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.048, 0]} material={ceramicMat(color)} castShadow receiveShadow>
        <cylinderGeometry args={[0.04, 0.037, 0.095, 28]} />
      </mesh>
      <mesh position={[0, 0.0957, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat('#3b2416', 0.25)}>
        <circleGeometry args={[0.034, 24]} />
      </mesh>
      <mesh position={[0.046, 0.05, 0]} material={ceramicMat(color)} castShadow>
        <torusGeometry args={[0.022, 0.006, 10, 20]} />
      </mesh>
    </group>
  );
}
