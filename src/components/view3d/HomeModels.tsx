import { BAR_TABLE_H, FURNITURE_CATALOG, WASHER_TOWER_H } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { shoeRackDoors, sinkDoors, sinkLayout } from '../../lib/furnitureSize';
import type { PieceProps } from './CatalogModels';
import { M } from './coords';
import { boardMat, ceramicMat, chromeMat, gapMat, metalMat, mirrorMat, paintMat, plasticMat, steelMat, tvScreenMat, woodMat } from './materials';
import { RBox } from './parts';
import { Mug, Rod, Slab, Turned, discProfile } from './pieces';

/**
 * 주방·가전·현관 가구의 상세 모델 (좌표 기준은 CatalogModels 와 같음: 중심 바닥 원점, 앞 = +z).
 * 이미 쓰는 재질만 나눠 쓰고 부재는 Merged 가 재질별로 합쳐 그리므로, 하나 더 놓아도 그리기 호출은 몇 번만 늘어난다.
 */

const CORNERS: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

/** 틈을 두고 나란히 붙는 문짝 */
function Doors({ n, w, h, y, z, color }: { n: number; w: number; h: number; y: number; z: number; color: string }) {
  const dw = w / n;
  return (
    <>
      <mesh position={[0, y, z - 0.0095]} material={gapMat()}>
        <planeGeometry args={[w - 0.006, h - 0.004]} />
      </mesh>
      {Array.from({ length: n }, (_, i) => (
        <RBox key={i} args={[dw - 0.006, h - 0.006, 0.018]} radius={0.003} position={[-w / 2 + dw * (i + 0.5), y, z]} material={boardMat(color, true)} />
      ))}
    </>
  );
}

/** 하부장 + 상판(싱크볼 자리는 실제로 뚫림) + 스테인리스 볼 + 수전 + 인덕션 */
export function Sink({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.sink.color;
  const { cook, bowl, burners, faucet } = sinkLayout(w * 100, d * 100);
  const [topT, kick] = [0.03, 0.1];
  const stone = paintMat(FURNITURE_CATALOG.sink.accent, 0.38);
  const steel = metalMat('#cfd3d7');
  const bodyH = h - topT - kick;
  const [x0, x1, z0, z1] = [M(bowl.x), M(bowl.x + bowl.w), M(bowl.y), M(bowl.y + bowl.h)];
  const [bw, bd, deep] = [x1 - x0, z1 - z0, 0.18];
  const [bx, bz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const top = (ax: number, bx2: number, az: number, bz2: number) => (
    <RBox key={`${ax}${az}`} args={[bx2 - ax, topT, bz2 - az]} radius={0.003} position={[(ax + bx2) / 2, h - topT / 2, (az + bz2) / 2]} material={stone} />
  );
  const [fx, fz] = [M(faucet.x), M(faucet.y)];

  return (
    <>
      <RBox args={[w - 0.01, kick, d - 0.1]} radius={0.003} position={[0, kick / 2, -0.04]} material={plasticMat('#33383f', 0.7)} />
      {/* 옆판·밑판·뒤판: 볼이 들어가는 속은 비워 둠 */}
      {[-1, 1].map((s) => (
        <RBox key={s} args={[0.018, bodyH, d - 0.03]} radius={0.003} position={[s * (w / 2 - 0.009), kick + bodyH / 2, -0.012]} material={boardMat(color, true)} />
      ))}
      <RBox args={[w - 0.03, 0.018, d - 0.04]} radius={0.003} position={[0, kick + 0.009, -0.012]} material={boardMat(color)} />
      <RBox args={[w - 0.03, bodyH, 0.01]} radius={0.003} position={[0, kick + bodyH / 2, -d / 2 + 0.012]} material={boardMat(color)} castShadow={false} />
      <Doors n={sinkDoors(w * 100)} w={w - 0.004} h={bodyH - 0.024} y={kick + (bodyH - 0.024) / 2} z={d / 2 - 0.016} color={color} />
      {/* 손잡이 대신 문 위쪽의 손끼움 홈 */}
      <mesh position={[0, kick + bodyH - 0.012, d / 2 - 0.022]} material={gapMat()}>
        <planeGeometry args={[w - 0.01, 0.026]} />
      </mesh>

      {top(-w / 2, x0, -d / 2, d / 2)}
      {top(x1, w / 2, -d / 2, d / 2)}
      {top(x0, x1, -d / 2, z0)}
      {top(x0, x1, z1, d / 2)}

      {/* 싱크볼: 테두리 + 안쪽 네 면 + 바닥 + 배수구 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[bw + 0.012, 0.004, 0.014]} radius={0.0015} position={[bx, h + 0.001, bz + s * (bd / 2)]} material={steel} castShadow={false} />
          <RBox args={[0.014, 0.004, bd]} radius={0.0015} position={[bx + s * (bw / 2), h + 0.001, bz]} material={steel} castShadow={false} />
          <mesh position={[bx, h - deep / 2, bz + s * (bd / 2 - 0.001)]} rotation={[0, s > 0 ? Math.PI : 0, 0]} material={steel} receiveShadow>
            <planeGeometry args={[bw, deep]} />
          </mesh>
          <mesh position={[bx + s * (bw / 2 - 0.001), h - deep / 2, bz]} rotation={[0, (-s * Math.PI) / 2, 0]} material={steel} receiveShadow>
            <planeGeometry args={[bd, deep]} />
          </mesh>
        </group>
      ))}
      <mesh position={[bx, h - deep, bz]} rotation={[-Math.PI / 2, 0, 0]} material={steel} receiveShadow>
        <planeGeometry args={[bw, bd]} />
      </mesh>
      <Turned profile={[[0, 0.001], [0.022, 0.001], [0.026, 0.003], [0.042, 0.003], [0.044, 0]]} seg={24} position={[bx, h - deep, bz - bd * 0.05]} material={chromeMat()} />

      {/* 수전: 위로 섰다가 볼 쪽으로 굽는 관 + 옆 레버 */}
      <Turned profile={discProfile(0.026, h, h + 0.012, 0.003)} seg={24} position={[fx, 0, fz]} material={chromeMat()} />
      <Rod from={[fx, h, fz]} to={[fx, h + 0.24, fz]} r={0.012} seg={16} material={chromeMat()} />
      <mesh position={[fx, h + 0.24, fz + 0.07]} rotation={[0, -Math.PI / 2, 0]} material={chromeMat()} castShadow>
        <torusGeometry args={[0.07, 0.012, 10, 20, Math.PI]} />
      </mesh>
      <Rod from={[fx, h + 0.24, fz + 0.14]} to={[fx, h + 0.19, fz + 0.14]} r={0.012} r2={0.0135} seg={16} material={chromeMat()} />
      <Rod from={[fx, h + 0.07, fz]} to={[fx + 0.07, h + 0.095, fz]} r={0.007} r2={0.005} seg={10} material={chromeMat()} />

      {/* 인덕션: 검은 유리 + 화구 원 + 터치 표시 */}
      <RBox args={[M(cook.w), 0.008, M(cook.h)]} radius={0.003} position={[M(cook.x + cook.w / 2), h + 0.003, M(cook.y + cook.h / 2)]} material={plasticMat('#14171b', 0.12)} />
      {burners.map((b) => (
        <group key={b.x} position={[M(b.x), h + 0.0074, M(b.y)]} rotation={[-Math.PI / 2, 0, 0]}>
          {[1, 0.55].map((k) => (
            <mesh key={k} material={paintMat('#a9b0b8', 0.5)}>
              <ringGeometry args={[M(b.r) * k - 0.0025, M(b.r) * k, 40]} />
            </mesh>
          ))}
          <mesh position={[0, -M(cook.y + cook.h - 2.6 - b.y), 0]} material={paintMat('#d9534a', 0.5)}>
            <circleGeometry args={[0.004, 12]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** 식탁(원목 다리) · 바 테이블(가는 철제 틀 + 발받침) */
export function DiningTable({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.diningTable.color;
  const bar = h * 100 >= BAR_TABLE_H;
  const topT = bar ? 0.03 : 0.026;
  const under = h - topT;
  const x = w / 2 - (bar ? 0.04 : 0.06);
  const z = d / 2 - (bar ? 0.04 : 0.06);
  const frame = metalMat(FURNITURE_CATALOG.diningTable.accent);
  const wood = woodMat(tint ? toneColor(tint, -0.16) : '#b58d60', true);
  const foot = 0.24;

  return (
    <>
      <Slab size={[w, d, topT]} corner={bar ? 0.012 : 0.03} position={[0, h - topT / 2, 0]} material={boardMat(color)} />
      {CORNERS.map(([sx, sz]) =>
        bar ? (
          <RBox key={`${sx}${sz}`} args={[0.026, under, 0.026]} radius={0.004} position={[sx * x, under / 2, sz * z]} material={frame} />
        ) : (
          <Rod key={`${sx}${sz}`} from={[sx * (x + 0.012), 0, sz * (z + 0.012)]} to={[sx * x, under, sz * z]} r={0.014} r2={0.022} seg={16} material={wood} />
        ),
      )}
      {/* 상판을 받치는 가로대. 바 테이블은 발을 올리는 틀을 아래에 한 번 더 */}
      {(bar ? [under - 0.013, foot] : [under - 0.03]).map((y) =>
        [-1, 1].map((s) => (
          <group key={`${y}${s}`}>
            <RBox args={[x * 2, bar ? 0.022 : 0.05, 0.018]} radius={0.004} position={[0, y, s * z]} material={bar ? frame : wood} />
            <RBox args={[0.018, bar ? 0.022 : 0.05, z * 2]} radius={0.004} position={[s * x, y, 0]} material={bar ? frame : wood} />
          </group>
        )),
      )}
      {bar ? (
        <>
          <Mug position={[-w * 0.24, h, 0.02]} />
          <Mug position={[w * 0.22, h, -0.03]} color="#7a8b6f" />
        </>
      ) : (
        [-1, 1].map((s) => (
          <Turned key={s} profile={[[0, 0], [0.06, 0], [0.105, 0.014], [0.103, 0.017], [0.058, 0.005], [0, 0.005]]} position={[s * w * 0.24, h, 0]} material={ceramicMat(s < 0 ? '#f2efe8' : '#c9d2d6')} />
        ))
      )}
    </>
  );
}

/** 이동식 TV: 원형 받침 + 가는 기둥 + 살짝 뒤로 젖힌 얇은 화면 */
export function MobileTv({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.mobileTv.color;
  const shell = steelMat(color);
  const r = Math.min(w, d) / 2 - 0.01;
  const tilt = 0.12;
  const sh = w * 0.585;
  const y = h - (sh / 2) * Math.cos(tilt) - 0.002;
  const poleZ = -0.05;

  return (
    <>
      {/* 바닥에서 살짝 뜬 원형 받침 (아래 바퀴는 그늘로) */}
      <Turned profile={[[0, 0], [r * 0.82, 0], [r * 0.82, 0.018], [0, 0.018]]} material={plasticMat('#22262b', 0.7)} />
      <Turned profile={discProfile(r, 0.016, 0.042, 0.008)} seg={44} material={shell} />
      <Rod from={[0, 0.04, poleZ]} to={[0, y, poleZ]} r={0.016} seg={18} material={shell} />
      <RBox args={[0.1, 0.1, 0.03]} radius={0.01} position={[0, y, poleZ + 0.018]} material={shell} />
      <group position={[0, y, 0]} rotation={[-tilt, 0, 0]}>
        <RBox args={[w, sh, 0.024]} radius={0.01} material={shell} />
        <RBox args={[w - 0.014, sh - 0.014, 0.004]} radius={0.0018} position={[0, 0, 0.0125]} material={plasticMat(FURNITURE_CATALOG.mobileTv.accent, 0.3)} castShadow={false} />
        <mesh position={[0, 0, 0.0152]} material={tvScreenMat()}>
          <planeGeometry args={[w - 0.032, sh - 0.032]} />
        </mesh>
      </group>
    </>
  );
}

/** 둥근 유리문: 은색 테 + 안으로 어두운 볼록 유리 */
function RoundDoor({ y, z, r }: { y: number; z: number; r: number }) {
  return (
    <group position={[0, y, z]} rotation={[Math.PI / 2, 0, 0]}>
      <Turned profile={[[0, 0], [r, 0], [r, 0.012], [r * 0.94, 0.022], [r * 0.78, 0.024], [r * 0.76, 0.012], [0, 0.012]]} seg={44} material={metalMat('#c3c7cc')} />
      <Turned profile={[[r * 0.77, 0.012], [r * 0.7, 0.024], [r * 0.5, 0.034], [r * 0.26, 0.04], [0, 0.042]]} seg={36} material={plasticMat('#1a2129', 0.08)} castShadow={false} />
      {/* 문 손잡이 홈 */}
      <RBox args={[0.014, 0.012, 0.09]} radius={0.004} position={[-r * 0.86, 0.022, 0]} material={plasticMat('#33383f', 0.5)} castShadow={false} />
    </group>
  );
}

/** 조작부: 어두운 유리 띠 + 다이얼 + 표시창 */
function ControlPanel({ w, h, y, z }: { w: number; h: number; y: number; z: number }) {
  return (
    <group position={[0, y, z]}>
      <RBox args={[w - 0.03, h, 0.008]} radius={0.003} material={plasticMat(FURNITURE_CATALOG.washer.accent, 0.22)} castShadow={false} />
      <mesh position={[0, 0, 0.01]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat()} castShadow>
        <cylinderGeometry args={[Math.min(0.028, h * 0.36), Math.min(0.03, h * 0.38), 0.016, 28]} />
      </mesh>
      <mesh position={[w * 0.24, 0, 0.0045]} material={paintMat('#9fd3e6', 0.4)}>
        <planeGeometry args={[w * 0.17, h * 0.3]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-w * 0.32 + i * 0.03, 0, 0.0045]} material={paintMat('#cbd5e1', 0.5)}>
          <circleGeometry args={[0.004, 12]} />
        </mesh>
      ))}
    </group>
  );
}

/** 드럼 세탁기. 높으면 건조기를 위에 올린 타워: 둥근 문 둘 + 가운데 조작부 */
export function Washer({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.washer.color;
  const shell = steelMat(color);
  const tower = h * 100 >= WASHER_TOWER_H;
  const foot = 0.022;
  // 문이 볼록하게 나오는 만큼 몸체를 뒤로
  const bd = d - 0.045;
  const face = d / 2 - 0.045;
  const cz = -0.0225;
  const r = Math.min(w * 0.36, 0.25);
  const panel = tower ? 0.13 : 0.1;
  const unit = tower ? (h - foot - panel) / 2 : h - foot;

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.06), foot / 2, cz + sz * (bd / 2 - 0.06)]} material={plasticMat('#22262b', 0.7)}>
          <cylinderGeometry args={[0.022, 0.022, foot, 14]} />
        </mesh>
      ))}
      {tower ? (
        <>
          <RBox args={[w, unit, bd]} radius={0.014} position={[0, foot + unit / 2, cz]} material={shell} />
          <RBox args={[w - 0.004, panel + 0.004, bd - 0.004]} radius={0.004} position={[0, foot + unit + panel / 2, cz]} material={steelMat(toneColor(color, -0.08))} />
          <RBox args={[w, unit, bd]} radius={0.014} position={[0, foot + unit + panel + unit / 2, cz]} material={shell} />
          <ControlPanel w={w} h={panel - 0.03} y={foot + unit + panel / 2} z={face} />
          <RoundDoor y={foot + unit * 0.52} z={face} r={r} />
          <RoundDoor y={foot + unit + panel + unit * 0.5} z={face} r={r} />
        </>
      ) : (
        <>
          <RBox args={[w, unit, bd]} radius={0.014} position={[0, foot + unit / 2, cz]} material={shell} />
          <ControlPanel w={w} h={panel - 0.03} y={h - panel / 2 - 0.008} z={face} />
          <RoundDoor y={foot + (unit - panel) * 0.52} z={face} r={r} />
          {/* 아래 배수 필터 뚜껑 */}
          <RBox args={[0.1, 0.05, 0.004]} radius={0.0015} position={[w / 2 - 0.1, foot + 0.05, face]} material={steelMat(toneColor(color, -0.1))} castShadow={false} />
        </>
      )}
    </>
  );
}

/** 스탠드 에어컨: 모서리가 둥근 기둥 + 위쪽 송풍구 날개 */
export function StandAC({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.standAC.color;
  const shell = paintMat(color, 0.42);
  const base = 0.045;
  const vent = { w: w * 0.62, h: h * 0.24, y: h * 0.78 };
  const fins = 9;
  const front = d / 2 - 0.012;

  return (
    <>
      <RBox args={[w * 0.92, base, d * 0.92]} radius={0.02} position={[0, base / 2, 0]} material={plasticMat('#3a3f46', 0.6)} />
      <RBox args={[w, h - base, d - 0.024]} radius={Math.min(w, d) * 0.2} position={[0, base + (h - base) / 2, 0]} material={shell} />
      {/* 앞판: 몸체보다 한 단 나온 평평한 면 */}
      <RBox args={[w * 0.74, h - base - 0.12, 0.02]} radius={0.008} position={[0, base + (h - base) / 2, front - 0.004]} material={paintMat(toneColor(color, 0.3), 0.36)} />
      <RBox args={[vent.w, vent.h, 0.004]} radius={0.0015} position={[0, vent.y, front + 0.0055]} material={gapMat()} castShadow={false} />
      {Array.from({ length: fins }, (_, i) => (
        <RBox key={i} args={[vent.w - 0.008, 0.008, 0.014]} radius={0.002} position={[0, vent.y - vent.h / 2 + (vent.h * (i + 0.5)) / fins, front + 0.006]} rotation={[0.5, 0, 0]} material={shell} castShadow={false} />
      ))}
      {/* 표시창 + 아래쪽 장식 띠 */}
      <mesh position={[0, vent.y - vent.h / 2 - 0.07, front + 0.0066]} material={paintMat('#9fd3e6', 0.4)}>
        <planeGeometry args={[0.05, 0.02]} />
      </mesh>
      <RBox args={[w * 0.74, 0.006, 0.004]} radius={0.0015} position={[0, h * 0.34, front + 0.0065]} material={metalMat(FURNITURE_CATALOG.standAC.accent)} castShadow={false} />
    </>
  );
}

/** 벽걸이 에어컨 본체 (원점 = 아랫면 가운데, 등 = -z). 벽 위 자리는 WallUnit3D 가 정함 */
export function WallAC({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.wallAC.color;
  const shell = paintMat(color, 0.36);
  const slot = Math.min(0.07, h * 0.25);
  const front = d / 2;

  return (
    <>
      <RBox args={[w, h - slot * 0.5, d]} radius={Math.min(0.045, h * 0.16)} position={[0, slot * 0.5 + (h - slot * 0.5) / 2, 0]} material={shell} />
      {/* 아래 앞쪽 송풍구: 어두운 홈 + 비스듬히 열린 날개 */}
      <RBox args={[w - 0.1, slot, d * 0.72]} radius={0.012} position={[0, slot / 2 + 0.004, -d * 0.06]} material={plasticMat('#2b2f36', 0.6)} />
      <RBox args={[w - 0.11, 0.008, slot * 1.15]} radius={0.003} position={[0, slot * 0.36, front - slot * 0.62]} rotation={[0.62, 0, 0]} material={shell} />
      <mesh position={[0, h * 0.52, front + 0.0006]} material={paintMat(toneColor(color, -0.16), 0.5)}>
        <planeGeometry args={[w - 0.1, 0.0025]} />
      </mesh>
      <mesh position={[w / 2 - 0.09, h * 0.42, front + 0.0008]} material={paintMat('#7cc4dd', 0.4)}>
        <planeGeometry args={[0.03, 0.01]} />
      </mesh>
      {/* 윗면 흡입구 */}
      {[-0.22, 0, 0.22].map((k) => (
        <RBox key={k} args={[w - 0.1, 0.003, 0.014]} radius={0.001} position={[0, h + 0.0005, k * d]} material={gapMat()} castShadow={false} />
      ))}
    </>
  );
}

/** 신발장: 바닥에서 띄운 몸통 + 문짝 + 원목 상판 선반 */
export function ShoeRack({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.shoeRack.color;
  const lift = Math.min(0.13, h * 0.14);
  const topT = 0.024;
  const bodyH = h - lift - topT;
  const n = shoeRackDoors(w * 100);
  const dw = (w - 0.012) / n;
  const z = d / 2 - 0.011;

  return (
    <>
      {/* 뒤로 물러난 받침: 앞에서는 떠 보이고 아래에 신발을 넣을 수 있음 */}
      <RBox args={[w - 0.08, lift, d * 0.4]} radius={0.004} position={[0, lift / 2, -d * 0.26]} material={paintMat(toneColor(color, -0.45), 0.8)} />
      <RBox args={[w - 0.006, bodyH, d - 0.022]} radius={0.005} position={[0, lift + bodyH / 2, -0.011]} material={boardMat(color, true)} />
      <Doors n={n} w={w - 0.012} h={bodyH - 0.01} y={lift + bodyH / 2} z={z} color={color} />
      {Array.from({ length: n }, (_, i) => {
        // 두 짝씩 마주 보는 손잡이, 홀수 끝 짝은 안쪽
        const s = i === n - 1 && n % 2 ? -1 : i % 2 ? -1 : 1;
        return <RBox key={i} args={[0.009, 0.13, 0.014]} radius={0.003} position={[-(w - 0.012) / 2 + dw * (i + 0.5) + s * (dw / 2 - 0.03), lift + bodyH * 0.62, z + 0.014]} material={metalMat('#8d9299')} />;
      })}
      <RBox args={[w, topT, d]} radius={0.005} position={[0, h - topT / 2, 0]} material={woodMat(FURNITURE_CATALOG.shoeRack.accent)} />
      {/* 상판 위: 열쇠 접시와 작은 화병 */}
      <Turned profile={[[0, 0], [0.05, 0], [0.075, 0.014], [0.072, 0.017], [0.046, 0.006], [0, 0.006]]} position={[-w * 0.26, h, 0.02]} material={ceramicMat('#c9d2d6')} />
      <Turned profile={[[0, 0], [0.03, 0], [0.042, 0.05], [0.036, 0.1], [0.017, 0.135], [0.02, 0.155], [0.015, 0.155], [0.012, 0.13], [0, 0.11]]} position={[w * 0.3, h, -0.02]} material={ceramicMat('#b98b5e')} />
    </>
  );
}

/** 벽에 기댄 슬림 전신거울: 받침 다리 없이 두께(d) 안에서 살짝 기울임 */
export function LeaningMirror({ w, d, h, tint }: PieceProps) {
  const frame = boardMat(tint ?? FURNITURE_CATALOG.mirror.color, true);
  const [bar, thick] = [0.022, 0.024];
  const lean = Math.asin(Math.max(0.004, d - 0.032) / h);
  const len = h / Math.cos(lean) - 0.006;
  return (
    <group position={[0, 0.003, d / 2 - 0.014]} rotation={[-lean, 0, 0]}>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[bar, len, thick]} radius={0.005} position={[s * (w / 2 - bar / 2), len / 2, 0]} material={frame} />
      ))}
      {[bar / 2, len - bar / 2].map((y) => (
        <RBox key={y} args={[w - bar * 2 + 0.004, bar, thick - 0.002]} radius={0.004} position={[0, y, 0]} material={frame} />
      ))}
      <RBox args={[w - bar * 2 + 0.008, len - bar * 2 + 0.008, 0.008]} radius={0.002} position={[0, len / 2, -0.005]} material={paintMat('#6b5b49', 0.85)} />
      <Slab upright size={[w - bar * 2 + 0.004, len - bar * 2 + 0.004, 0.004]} corner={0.002} position={[0, len / 2, 0.002]} material={mirrorMat()} castShadow={false} />
    </group>
  );
}
