import { Environment, Lightformer } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Color, CubeCamera, type Scene } from 'three';
import { accentShownColor, floorShownColor, wallShownColor } from '../../data/interiorCatalog';
import { computeSun, sunHitsWall } from '../../lib/sun';
import { coverOf } from '../../lib/treatments';
import { useLayoutStore } from '../../store/layoutStore';
import type { Wall, WindowOpening } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { LAMP_COLOR } from './lampColor';

/**
 * 실내뷰의 반사 환경(IBL): 외부 HDRI 없이 지금 방을 그대로 본뜬 발광판(Lightformer)으로 굽는다.
 * 창은 실제 자리·크기의 하늘빛 판, 벽·바닥·천장은 지금 고른 색이 빛을 되돌리는 판이라
 * 가구 문짝·금속·유리·마루에 "이 방의 창"이 비치고, 창을 마주 본 면은 밝고 등진 면은 차분해진다.
 */

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
/** 반사를 재는 높이 (m): 책상과 눈높이 사이 */
const PROBE_Y = 1.15;
/** 시간 슬라이더·색 고르기를 끄는 동안 매번 굽지 않고, 이만큼 멈추면 한 번 구움 (ms) */
const SETTLE = 90;

/** 면이 되돌리는 빛의 색 = 면 색 × 비치는 빛의 색 */
const tint = (surface: string, light: string) => `#${new Color(surface).multiply(new Color(light)).getHexString()}`;

function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), SETTLE);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

/** drei 의 Environment 는 구운 큐브맵을 지우지 않으므로, 3D 화면이 닫힐 때 함께 비움 (Environment 안에 둠) */
function DisposeWithScene() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const targets: CubeCamera['renderTarget'][] = [];
    scene.traverse((o) => o instanceof CubeCamera && targets.push(o.renderTarget));
    return () =>
      targets.forEach((t) => {
        t.texture.dispose();
        t.dispose();
      });
  }, [scene]);
  return null;
}

/** holder.environment 에 구운 환경맵을 담음. 화면에 쓸지는 SceneLighting 이 정함 */
export function RoomProbe({ holder }: { holder: Scene }) {
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const interior = useLayoutStore((s) => s.interior);
  const { level, color: light, cove } = useCeilingLight();

  const lamps = useLayoutStore((s) => s.interior.lampOn) || computeSun(hour, facing).isNight;
  const input = useMemo(() => ({ hour, facing, room, openings, interior, level, light, cove, lamps }), [hour, facing, room, openings, interior, level, light, cove, lamps]);
  const at = useSettled(input);

  // Environment 는 자식이 바뀔 때만 다시 구우므로, 입력이 그대로면 같은 자식을 돌려줌
  const panels = useMemo(() => {
    const sun = computeSun(at.hour, at.facing);
    const [W, D, H] = [M(at.room.width), M(at.room.depth), M(at.room.wallHeight)];
    const day = Math.min(1, sun.windowIntensity / 5);
    const lit = at.level * (sun.isNight ? 1 : 0.45);
    const wall = wallShownColor(at.interior);
    const floor = floorShownColor(at.interior);
    const windows = at.openings.filter((o): o is WindowOpening => o.kind === 'window');
    const glassWalls = new Set(windows.map((o) => o.wall));
    const direct = windows.some((o) => sunHitsWall(sun, o.wall));
    // 벽과 원목 마루 사이를 여러 번 오간 빛은 창빛보다 조금 더 따뜻함
    const daylight = tint(`#${new Color(sun.sky).lerp(new Color('#ffffff'), 0.48).getHexString()}`, '#fff8ee');
    /** 낮빛과 등불이 이 면에 만드는 밝기를 섞음 */
    const glow = (surface: string, byDay: number, byLamp: number) => {
      const total = byDay * day + byLamp * lit + (sun.isNight ? 0.035 : 0.05);
      const tone = `#${new Color(daylight).lerp(new Color(at.light), total > 0 ? (byLamp * lit) / total : 0).getHexString()}`;
      return { color: tint(surface, tone), intensity: total };
    };

    const out: ReactNode[] = [<DisposeWithScene key="dispose" />];
    // 바닥: 햇살이 닿으면 더 밝고 따뜻하게
    const ground = glow(`#${new Color(floor).lerp(new Color('#ffffff'), 0.62).getHexString()}`, direct ? 0.68 : 0.52, 0.4);
    out.push(<Lightformer key="floor" {...ground} position={[0, -PROBE_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[W, D, 1]} />);
    out.push(<Lightformer key="ceiling" {...glow('#f8f5f0', 0.66, 0.5)} position={[0, H - PROBE_Y, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[W, D, 1]} />);
    for (const w of WALLS) {
      const t = wallTransform(w, at.room);
      const surface = at.interior.accentWall?.wall === w ? accentShownColor(at.interior.accentWall) : wall;
      // 창이 난 벽은 빛을 등져 가장 어둡고, 나머지 벽은 창빛을 받아 밝음
      const paint = glow(surface, glassWalls.has(w) ? 0.4 : 0.76, 0.36);
      const length = M(t.length);
      out.push(
        <group key={w} position={[t.position[0], -PROBE_Y, t.position[2]]} rotation={[0, t.rotationY, 0]}>
          <Lightformer {...paint} position={[length / 2, H / 2, 0]} scale={[length, H, 1]} />
          {windows
            .filter((o) => o.wall === w)
            .map((o) => {
              const [u0, u1] = wallSpan(o.offset, o.width, t.length, t.flip);
              const n = o.width < 150 ? 2 : 3;
              const pane = M(o.width) / n;
              const cover = coverOf(o).sky;
              const power = (3.6 * day + (sun.isNight ? 0.12 : 0.5)) * cover;
              // 창짝 사이 창살이 비치도록 유리를 나눠 놓음
              return Array.from({ length: n }, (_, i) => (
                <Lightformer
                  key={`${o.id}-${i}`}
                  color={sun.sky}
                  intensity={power}
                  position={[M(Math.min(u0, u1)) + pane * (i + 0.5), M(o.sillHeight + o.height / 2), 0.02]}
                  scale={[Math.max(0.05, pane - 0.08), Math.max(0.05, M(o.height) - 0.14), 1]}
                />
              ));
            })}
        </group>,
      );
    }
    if (at.level > 0) {
      out.push(
        <Lightformer key="light" form="circle" color={at.light} intensity={4.5 * lit} position={[0, H - PROBE_Y - 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} scale={0.32} />,
        <Lightformer key="cove" color={at.cove} intensity={1.6 * lit} position={[0, H - PROBE_Y - 0.08, -D / 2 + 0.05]} scale={[W * 0.8, 0.12, 1]} />,
      );
    }
    if (at.lamps) {
      const [x, z] = toWorld(at.room.width * 0.18, at.room.depth * 0.18, at.room);
      out.push(<Lightformer key="lamp" color={LAMP_COLOR} intensity={5} position={[x, -0.25, z]} target={[0, 0, 0]} scale={[0.3, 0.26, 1]} />);
    }
    return out;
  }, [at]);

  return (
    <Environment scene={holder} resolution={256} frames={1} near={0.05} far={60} environmentIntensity={1}>
      {panels}
    </Environment>
  );
}
