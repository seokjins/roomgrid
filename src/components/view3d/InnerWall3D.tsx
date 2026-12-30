import { useMemo } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { WallPattern } from '../../data/interiorCatalog';
import { COVE_RISE } from '../../lib/ceiling';
import { mixColor, skirtingColor, toneColor } from '../../lib/colors';
import { entrywayPlace, entrywaySkirt } from '../../lib/entryway';
import { wallMode } from '../../lib/furnitureSize';
import { wallLift } from '../../lib/wallRelief';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room } from '../../types/layout';
import { M } from './coords';
import { useLook } from './look';
import { boardMat, gapMat, paintMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, type V3 } from './parts';
import { Baseboard, SHELL_COLOR, useBaseFinish, useTintMat } from './RoomShell';
import { useMeterPlane } from './soft';
import { Louvers, Wainscot } from './WallRelief';

/**
 * 방 안에 세우는 내부 벽 (중심 바닥 원점, 길이 = x, 두께 = z).
 * 마감을 따로 고르지 않으면 지금 방 벽지와 같은 재질을 그대로 나눠 써, 바깥벽과 이어져 보인다.
 */

const WHITE = FURNITURE_CATALOG.innerWall.color;
const WOOD = FURNITURE_CATALOG.innerWall.accent;
/** 천장까지 닿지 않는 벽의 윗면을 덮는 두겁 두께 (m) */
const CAP = 0.022;
const NO_HOLES: [] = [];

/** 벽의 네 면: [면 이름, 가운데 자리, 돌린 각도, 길이] (m). 각 면의 로컬 +z 가 바깥 */
const sidesOf = (w: number, d: number): [string, V3, number, number][] => [
  ['front', [-w / 2, 0, d / 2], 0, w],
  ['back', [w / 2, 0, -d / 2], Math.PI, w],
  ['right', [w / 2, 0, d / 2], Math.PI / 2, d],
  ['left', [-w / 2, 0, -d / 2], -Math.PI / 2, d],
];

/** 벽지 한 면 */
function Sheet({ w, h, material }: { w: number; h: number; material: Parameters<typeof RBox>[0]['material'] }) {
  const geometry = useMeterPlane(w, h);
  return <mesh geometry={geometry} material={material} position={[w / 2, h / 2, 0]} receiveShadow />;
}

function PaperedWall({ w, d, h, full }: { w: number; d: number; h: number; full: boolean }) {
  const { material, color, louver, pattern } = useBaseFinish();
  const skirting = useTintMat(skirtingColor(color), 0.5);
  const body = paintMat(SHELL_COLOR, 0.95);
  // 루버 사이로 보이는 안쪽 판은 그늘진 어두운 나무색 (바깥벽과 같게)
  const face = louver ? paintMat(mixColor(color, '#1d120a', 0.6), 0.95) : material;
  const top = full ? h : h - CAP;
  const relief = M(wallLift(pattern as WallPattern));
  const sides = sidesOf(w, d);
  return (
    <>
      <Merged>
        <RBox args={[w - 0.004, top, d - 0.004]} radius={0.001} position={[0, top / 2, 0]} material={body} />
        {sides.map(([key, position, turn, length]) => (
          <group key={key} position={position} rotation={[0, turn, 0]}>
            <Sheet w={length} h={top} material={face} />
            <Baseboard from={-1.2} to={length * 100 + 1.2} material={skirting} />
            {pattern === 'wainscot' && length === w && <Wainscot length={length * 100} height={top * 100} holes={NO_HOLES} material={material} />}
          </group>
        ))}
        {!full && <RBox args={[w + 0.012 + relief * 2, CAP, d + 0.012 + relief * 2]} radius={0.004} position={[0, h - CAP / 2, 0]} material={paintMat('#f6f4ef', 0.45)} />}
      </Merged>
      {louver &&
        sides.map(([key, position, turn, length]) => (
          <group key={key} position={position} rotation={[0, turn, 0]}>
            <Louvers length={length * 100} height={top * 100} holes={NO_HOLES} material={louver} />
          </group>
        ))}
    </>
  );
}

function WhiteWall({ w, d, h, full }: { w: number; d: number; h: number; full: boolean }) {
  const paint = paintMat(WHITE, 0.85);
  const trim = paintMat(toneColor(WHITE, -0.05), 0.5);
  const top = full ? h : h - CAP;
  return (
    <Merged>
      <RBox args={[w, top, d]} radius={0.002} position={[0, top / 2, 0]} material={paint} />
      <RBox args={[w + 0.02, 0.06, d + 0.02]} radius={0.003} position={[0, 0.03, 0]} material={trim} castShadow={false} />
      {!full && <RBox args={[w + 0.012, CAP, d + 0.012]} radius={0.004} position={[0, h - CAP / 2, 0]} material={trim} />}
    </Merged>
  );
}

/** 세로 우드 패널을 이어 붙인 벽: 패널 사이에 가는 줄눈 */
function WoodWall({ w, d, h, full }: { w: number; d: number; h: number; full: boolean }) {
  const wood = boardMat(WOOD);
  const top = full ? h : h - CAP;
  const count = Math.max(2, Math.round(w / 0.3));
  const plank = w / count;
  const skin = 0.012;
  return (
    <Merged>
      <RBox args={[w - 0.006, top - 0.002, d - skin * 2]} radius={0.001} position={[0, top / 2, 0]} material={gapMat()} />
      {[1, -1].flatMap((side) =>
        Array.from({ length: count }, (_, i) => (
          // 눕혀 만든 판을 세워 나뭇결이 위아래로 흐르게. 옆 판과 같은 무늬가 반복되지 않게 번갈아 뒤집음
          <RBox
            key={`${side}${i}`}
            args={[top, plank - 0.004, skin]}
            radius={0.0015}
            position={[-w / 2 + plank * (i + 0.5), top / 2, side * (d / 2 - skin / 2)]}
            rotation={[(i + (side > 0 ? 0 : 1)) % 4 < 2 ? 0 : Math.PI, 0, (i % 2 ? 1 : -1) * (Math.PI / 2)]}
            material={wood}
          />
        )),
      )}
      {[1, -1].map((side) => (
        <RBox key={side} args={[top, d - skin * 2, 0.008]} radius={0.0015} position={[side * (w / 2 - 0.004), top / 2, 0]} rotation={[0, Math.PI / 2, Math.PI / 2]} material={wood} />
      ))}
      {full ? (
        // 위에서 내려다볼 때 보이는 단면은 바깥벽과 같은 색
        <RBox args={[w, 0.004, d]} radius={0.001} position={[0, h - 0.001, 0]} material={paintMat(SHELL_COLOR, 0.95)} castShadow={false} />
      ) : (
        <RBox args={[w + 0.012, CAP, d + 0.012]} radius={0.004} position={[0, h - CAP / 2, 0]} material={wood} />
      )}
    </Merged>
  );
}

export function InnerWall3D({ item, room }: { item: Furniture; room: Room }) {
  // 현관에 걸친 벽은 낮은 바닥까지 내려옴 (방바닥에 묻힌 부분은 보이지 않음)
  const skirt = useLayoutStore((s) => (s.entryway ? entrywaySkirt(item, entrywayPlace(s.entryway, room, s.openings)) : 0));
  const inside = useLook() === 'inside';
  const size = useMemo(() => ({ w: M(item.w), d: M(item.d), h: M(item.h), full: wallMode(item.h) === 'full' }), [item.w, item.d, item.h]);
  const { w, d, h, full } = size;
  const Body = item.finish === 'wood' ? WoodWall : item.finish === 'white' ? WhiteWall : PaperedWall;
  return (
    <>
      <Body {...size} />
      {skirt > 0 && <RBox args={[w, M(skirt), d]} radius={0.001} position={[0, -M(skirt) / 2, 0]} material={paintMat(item.finish === 'wood' ? WOOD : SHELL_COLOR, 0.9)} castShadow={false} />}
      {/* 커튼박스 홈·마이너스 몰딩처럼 천장이 들려 있는 자리까지 벽을 이어, 위로 틈이 보이지 않게 */}
      {full && (
        <group visible={inside}>
          <DecorLayer>
            <RBox args={[w, COVE_RISE, d]} radius={0.001} position={[0, h + COVE_RISE / 2, 0]} material={paintMat(item.finish === 'wood' ? WOOD : SHELL_COLOR, 0.9)} castShadow={false} />
          </DecorLayer>
        </group>
      )}
    </>
  );
}
