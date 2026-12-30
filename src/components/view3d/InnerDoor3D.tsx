import { useMemo } from 'react';
import { innerSwing } from '../../lib/innerWalls';
import { slidePanels, type DoorSpan } from '../../lib/innerDoor';
import type { Furniture, Room } from '../../types/layout';
import { M } from './coords';
import { useLook, useLookStore } from './look';
import { chromeMat, metalMat, milkyGlassMat, paintMat, windowGlassMat, woodMat } from './materials';
import { flutedPane } from './Partitions';
import { RBox, type V3 } from './parts';
import { useGeometry } from './pieces';
import { DoorSwingFloor, LEAF_T, LeafPanel } from './RoomShell';

/**
 * 내부 벽에 낸 방문·중문의 문틀과 문짝 (벽 가운데 바닥 원점, 길이 = x, 앞쪽 = +z, 단위 m).
 * 상자 몇 개로만 만들어 휴대폰에서도 가볍게. 유리를 뺀 나머지는 벽과 함께 재질별로 합쳐 그려짐
 */

/** 문틀이 벽면을 덮는 폭 · 벽면에서 나온 두께 */
const LAP = 0.009;
const PROUD = 0.013;
/** 여닫이가 열려 있는 각도 */
const OPEN = (78 * Math.PI) / 180;
const SLIM = '#33363a';

interface Props {
  span: DoorSpan;
  /** 벽 두께 */
  d: number;
  /** 문 위에 인방이 있는지 (파티션은 위가 트임) */
  lintel: boolean;
}

/** 통로 둘레를 감싸는 문틀. jamb = 통로 안쪽으로 들어온 두께 */
function Frame({ span: { from, to, head }, d, lintel, jamb, material }: Props & { jamb: number; material: ReturnType<typeof paintMat> }) {
  const [a, b, h] = [M(from), M(to), M(head)];
  const depth = d + PROUD * 2;
  const top = lintel ? h + LAP : h;
  return (
    <>
      {[a + (jamb - LAP) / 2, b - (jamb - LAP) / 2].map((x) => (
        <RBox key={x} args={[jamb + LAP, top, depth]} radius={0.002} position={[x, top / 2, 0]} material={material} />
      ))}
      <RBox args={[b - a - jamb * 2, jamb + top - h, depth - 0.001]} radius={0.002} position={[(a + b) / 2, (h - jamb + top) / 2, 0]} material={material} />
    </>
  );
}

/** 문짝 없는 통로의 얇은 문틀: 루버·몰딩이 잘린 자리를 마감함 */
export const OpenFrame = (props: Props) => <Frame {...props} jamb={0.012} material={paintMat('#efebe4', 0.45)} />;

/** 여닫이 방문: 문틀 + 원목 문짝 + 레버 손잡이 */
export function SwingDoor({ span, d, lintel }: Props) {
  const { door, from, to, head } = span;
  const jamb = 0.02;
  const low = door.hinge !== 'right';
  /** 경첩에서 문짝이 뻗는 방향 · 열리는 쪽 */
  const dir = low ? 1 : -1;
  const out = door.side === 'back' ? -1 : 1;
  const w = M(to - from) - jamb * 2 - 0.006;
  const b = 0.008;
  const h = M(head) - jamb - 0.003 - b;
  const handle = paintMat('#2b2c2f', 0.5);
  const wood = woodMat('#c49a6c', true);
  const knob: V3 = [dir * (w - 0.065), Math.min(1, b + h * 0.48), 0];
  return (
    <>
      <Frame span={span} d={d} lintel={lintel} jamb={jamb} material={paintMat('#efebe4', 0.45)} />
      <group position={[low ? M(from) + jamb + 0.003 : M(to) - jamb - 0.003, 0, out * (d / 2 + PROUD - 0.004)]} rotation={[0, door.closed ? 0 : -out * dir * OPEN, 0]}>
        <RBox args={[w, h, LEAF_T]} radius={0.004} position={[(dir * w) / 2, b + h / 2, (-out * LEAF_T) / 2]} material={wood} />
        {[out, -out].map((side) => (
          <group key={side} position={[0, 0, side === out ? 0 : -out * LEAF_T]} rotation={[0, side > 0 ? 0 : Math.PI, 0]}>
            {[
              [0.7, 0.42],
              [0.255, 0.33],
            ].map(([k, ph]) => (
              <LeafPanel key={k} w={Math.max(0.1, w - 0.16)} h={h * ph} x={(side * dir * w) / 2} y={b + h * k} z={0} />
            ))}
            <RBox args={[0.05, 0.05, 0.007]} radius={0.002} position={[side * knob[0], knob[1], 0.0035]} material={handle} castShadow={false} />
            <RBox args={[0.016, 0.016, 0.04]} radius={0.002} position={[side * knob[0], knob[1], 0.024]} material={handle} castShadow={false} />
            <RBox args={[0.125, 0.016, 0.011]} radius={0.003} position={[side * (knob[0] - dir * 0.053), knob[1], 0.046]} material={handle} />
          </group>
        ))}
        {[b + 0.22, b + h - 0.22].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={chromeMat()}>
            <cylinderGeometry args={[0.007, 0.007, 0.09, 8]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

const JAMB = 0.025;
const RAIL = 0.022;

/** 슬라이딩 중문의 문짝 자리. 열면 한쪽에 겹쳐 서고, 닫으면 나란히 늘어서 통로를 채움 */
function slideLayout({ door, from, to, head }: DoorSpan, d: number) {
  const n = slidePanels(door.width);
  const [a, b] = [M(from) + JAMB, M(to) - JAMB];
  const lap = RAIL;
  const w = (b - a + lap * (n - 1)) / n;
  const gap = Math.min(0.024, (d - 0.02) / n);
  const panels = Array.from({ length: n }, (_, i) => {
    const step = door.closed ? i * (w - lap) : 0;
    const x = door.hinge === 'right' ? b - w / 2 - step : a + w / 2 + step;
    return { x, z: (i - (n - 1) / 2) * gap };
  });
  return { a, b, w, panels, y0: 0.008, y1: M(head) - JAMB - 0.004, thick: Math.min(0.018, gap - 0.003) };
}

/** 슬라이딩 중문: 진회색 슬림 프레임 + 위아래 레일 + 문짝 틀 (유리는 SlideGlass) */
export function SlideDoor({ span, d, lintel }: Props) {
  const { a, b, w, panels, y0, y1, thick } = slideLayout(span, d);
  const frame = paintMat(SLIM, 0.5);
  const h = y1 - y0;
  return (
    <>
      <Frame span={span} d={d} lintel={lintel} jamb={JAMB} material={frame} />
      {panels.map(({ x, z }, i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[(a + b) / 2 - x, 0.003, 0]} material={metalMat('#aeb2b8')} receiveShadow>
            <boxGeometry args={[b - a, 0.006, 0.008]} />
          </mesh>
          {[-1, 1].map((s) => (
            <RBox key={`v${s}`} args={[RAIL, h, thick]} radius={0.002} position={[(s * (w - RAIL)) / 2, (y0 + y1) / 2, 0]} material={frame} />
          ))}
          {[y0 + RAIL / 2, y1 - RAIL / 2].map((y) => (
            <RBox key={`h${y}`} args={[w - RAIL * 2, RAIL, thick]} radius={0.002} position={[0, y, 0]} material={frame} />
          ))}
        </group>
      ))}
    </>
  );
}

/** 중문 유리: 반투명은 골이 진 뽀얀 유리, 투명은 창유리와 같은 재질을 나눠 씀 */
export function SlideGlass({ span, d }: Pick<Props, 'span' | 'd'>) {
  const inside = useLook() === 'inside';
  const fx = useLookStore((s) => s.fx);
  const { w, panels, y0, y1 } = slideLayout(span, d);
  const clear = span.door.glass === 'clear';
  const [gw, gh] = [w - RAIL * 2, y1 - y0 - RAIL * 2];
  const fluted = useGeometry(() => flutedPane(gw, gh), [gw, gh]);
  return (
    <>
      {panels.map(({ x, z }, i) =>
        clear ? (
          <mesh key={`c${i}`} position={[x, (y0 + y1) / 2, z]} material={windowGlassMat(inside && !fx)} renderOrder={2}>
            <boxGeometry args={[gw, gh, 0.004]} />
          </mesh>
        ) : (
          <mesh key={`f${i}`} geometry={fluted} position={[x, y0 + RAIL, z]} material={milkyGlassMat()} renderOrder={2} receiveShadow />
        ),
      )}
    </>
  );
}

/** 여닫이 방문이 도는 자리를 바닥에 표시: 현관문과 같이 전체뷰에서, 그 벽을 골랐거나 가구가 막고 있을 때만 */
export function InnerSwings({ room, furniture, selectedId, blockedDoors }: { room: Room; furniture: Furniture[]; selectedId: string | null; blockedDoors: Set<string> }) {
  const inside = useLook() === 'inside';
  const doors = useMemo(() => furniture.flatMap((f) => (f.door ? [{ id: f.id, swing: innerSwing(f) }] : [])), [furniture]);
  return (
    <group visible={!inside}>
      {doors.map(({ id, swing }) => swing && (id === selectedId || blockedDoors.has(id)) && <DoorSwingFloor key={id} swing={swing} room={room} blocked={blockedDoors.has(id)} />)}
    </group>
  );
}
