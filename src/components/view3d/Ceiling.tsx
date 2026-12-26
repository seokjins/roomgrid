import { useEffect, useLayoutEffect, useMemo } from 'react';
import { AdditiveBlending, ClampToEdgeWrapping, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector2 } from 'three';
import { BEZEL, COVE_DEPTH, COVE_RISE, HOLE, LENS, LINE_RECESS, LINE_W, RECESS, SHADOW_GAP, ceilingPlan, coveWalls, type CeilingPlan } from '../../lib/ceiling';
import { createTexture, edgeFadeTexture, softSpotTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import type { Opening, Room, Wall } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { useDaylight } from './daylight';
import { M, wallTransform } from './coords';
import { useEntered, useLook, useLookStore } from './look';
import { lacquerMaps, paintMat, plasterMaps } from './materials';
import { Merged } from './Merged';
import { DecorLayer, type V3 } from './parts';
import { useGeometry } from './pieces';
import { insideOut, quadGeometry } from './quads';

/**
 * 실내뷰의 천장: 마이너스 몰딩(벽과 천장 사이의 가는 음영 틈) + 매입등·라인등·커튼박스 간접등.
 * 천장판에는 실제로 구멍을 뚫어 조명이 오목하게 들어가 보인다. 전체뷰에서는 숨김.
 */

/** 마이너스 몰딩 틈의 깊이 (m) */
const GAP_RISE = 0.016;

/** 벽 로컬 좌표에서 벽의 양 끝과 만나는 벽 [시작 쪽, 끝 쪽] */
const NEIGHBORS: Record<Wall, [Wall, Wall]> = { N: ['W', 'E'], S: ['E', 'W'], W: ['S', 'N'], E: ['N', 'S'] };
const WALLS: Wall[] = ['N', 'E', 'S', 'W'];

/** 조명 구멍이 뚫린 천장판 (아래를 봄) */
function boardGeometry({ board: b, spots, line }: CeilingPlan) {
  const shape = new Shape();
  shape.moveTo(b.x0, b.z0).lineTo(b.x1, b.z0).lineTo(b.x1, b.z1).lineTo(b.x0, b.z1).closePath();
  for (const [x, z] of spots) shape.holes.push(new Path().absarc(x, z, HOLE, 0, Math.PI * 2, true) as Path);
  if (line) {
    const [hx, hz] = line.alongX ? [line.length / 2, LINE_W / 2] : [LINE_W / 2, line.length / 2];
    const { x, z } = line;
    shape.holes.push(new Path().moveTo(x - hx, z - hz).lineTo(x - hx, z + hz).lineTo(x + hx, z + hz).lineTo(x + hx, z - hz).closePath() as Path);
  }
  return new ShapeGeometry(shape, 28).rotateX(Math.PI / 2);
}

/** 천장판 둘레의 마이너스 몰딩: 벽 쪽 틈 속 어두운 홈. [from, to] = 커튼박스와 만나는 끝을 뺀 구간 */
function GapStrip({ from, to, material }: { from: number; to: number; material: MeshStandardMaterial }) {
  const geometry = useGeometry(
    () =>
      quadGeometry([
        [[from, GAP_RISE, 0], [to, GAP_RISE, 0], [to, GAP_RISE, 0.05], [from, GAP_RISE, 0.05]],
        [[from, 0, 0], [to, 0, 0], [to, GAP_RISE, 0], [from, GAP_RISE, 0]],
      ]),
    [from, to],
  );
  return <mesh geometry={geometry} material={material} />;
}

/** 커튼박스 홈: 벽이 천장 위로 이어지고 그 속에서 간접등이 벽을 비춤 */
function CoveGroove({ length, trims, glow, box }: { length: number; trims: [number, number]; glow: MeshStandardMaterial; box: MeshStandardMaterial }) {
  const [start, end] = [trims[0], length - trims[1]];
  const lit = useGeometry(
    () =>
      quadGeometry([
        [[0, 0, 0], [length, 0, 0], [length, COVE_RISE, 0], [0, COVE_RISE, 0]],
        [[0, COVE_RISE, 0], [length, COVE_RISE, 0], [length, COVE_RISE, COVE_DEPTH], [0, COVE_RISE, COVE_DEPTH]],
        [[0, 0, COVE_DEPTH], [0, 0, 0], [0, COVE_RISE, 0], [0, COVE_RISE, COVE_DEPTH]],
        [[length, 0, 0], [length, 0, COVE_DEPTH], [length, COVE_RISE, COVE_DEPTH], [length, COVE_RISE, 0]],
      ]),
    [length],
  );
  const back = useGeometry(
    () => quadGeometry([[[end, 0, COVE_DEPTH], [start, 0, COVE_DEPTH], [start, COVE_RISE, COVE_DEPTH], [end, COVE_RISE, COVE_DEPTH]]]),
    [start, end],
  );
  return (
    <>
      <mesh geometry={lit} material={glow} />
      <mesh geometry={back} material={box} />
    </>
  );
}

/** 천장·벽 경계의 부드러운 그늘 (후처리 AO 가 꺼진 표준 화질에서 모서리를 또렷하게) */
function CornerShade({ length, from, to, height, inset, material }: { length: number; from: number; to: number; height: number; inset: number; material: MeshBasicMaterial }) {
  return (
    <>
      <mesh position={[(from + to) / 2, height - 0.0015, inset + 0.21]} rotation={[Math.PI / 2, 0, Math.PI]} material={material} renderOrder={1}>
        <planeGeometry args={[to - from, 0.42]} />
      </mesh>
      <mesh position={[length / 2, height - 0.17, 0.0018]} material={material} renderOrder={1}>
        <planeGeometry args={[length, 0.34]} />
      </mesh>
    </>
  );
}

/** 조명 밝기·색에 따라 바뀌는 재질 (서서히 켜지는 동안에도 재질만 바꿔 형상은 다시 만들지 않음) */
function useCeilingMaterials() {
  const { color, cove, coveOn } = useCeilingLight();
  const fx = useLookStore((s) => s.fx);
  const ao = useLookStore((s) => s.ao);
  const kit = useMemo(() => {
    const spot = createTexture(softSpotTexture());
    const fade = createTexture(edgeFadeTexture());
    for (const t of [spot, fade]) t.wrapS = t.wrapT = ClampToEdgeWrapping;
    const plain = (hex: string, roughness: number, trace: TraceTag = 'fill') => new MeshStandardMaterial({ color: hex, roughness, userData: { trace } });
    const halo = new MeshBasicMaterial({ alphaMap: spot, transparent: true, blending: AdditiveBlending, depthWrite: false });
    // 빛을 더하기만 해서 그리는 순서가 상관없으므로 한 덩어리로 합쳐 그림
    halo.userData.merge = true;
    return {
      // 고운 엠보싱 벽지를 바른 천장: 넓은 면이 플라스틱처럼 매끈해 보이지 않게.
      // 무늬는 실내뷰에 들어갈 때 그리고, 그전까지는 이미 있는 도장면 무늬를 넣어 둠 (셰이더 구성이 같아 다시 컴파일하지 않음)
      board: new MeshStandardMaterial({ color: '#faf8f4', ...lacquerMaps(), normalScale: new Vector2(0.5, 0.5), roughness: 1, userData: { trace: 'fill' satisfies TraceTag } }),
      // 새까만 선은 멀리서 계단처럼 끊겨 보이므로, 접촉 음영이 더해져도 부드러운 그늘로 보이는 회갈색
      gap: plain('#8f867b', 1),
      box: plain('#f1eee8', 0.9),
      cone: plain('#e6e3dd', 0.45),
      lens: plain('#fbfaf6', 0.6, 'listed'),
      cove: plain('#f6f2ea', 0.9),
      halo,
      shade: new MeshBasicMaterial({ color: '#17130f', alphaMap: fade, transparent: true, depthWrite: false }),
      maps: [spot, fade],
    };
  }, []);
  useEffect(
    () => () => {
      const { maps, ...materials } = kit;
      maps.forEach((t) => t.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    },
    [kit],
  );
  const entered = useEntered();
  useLayoutEffect(() => {
    if (entered) Object.assign(kit.board, plasterMaps());
  }, [kit, entered]);
  useDaylight(
    ({ level }) => {
      kit.board.emissive.set('#fff6ea');
      // 바닥·벽에서 되튄 빛: 천장이 시커멓게 죽지 않게 아주 옅게 스스로 밝음
      kit.board.emissiveIntensity = 0.035 + 0.045 * level;
      kit.cone.emissive.set(color);
      kit.cone.emissiveIntensity = 0.55 * level;
      kit.lens.emissive.set(color);
      kit.lens.emissiveIntensity = 0.04 + 5.2 * level;
      kit.cove.emissive.set(cove);
      kit.cove.emissiveIntensity = coveOn ? 1.5 * level : 0;
      kit.box.emissive.set(cove);
      kit.box.emissiveIntensity = coveOn ? 0.35 * level : 0;
      kit.halo.color.set(color);
      kit.halo.opacity = (fx ? 0.1 : 0.2) * level;
      kit.shade.opacity = ao ? 0.05 : 0.15;
    },
    [kit, color, cove, coveOn, fx, ao],
  );
  return kit;
}

/**
 * 접촉 음영(AO)이 켜졌을 때 오목한 조명 구멍을 평평한 천장으로 알아보게 하는 덮개.
 * 화면에는 아무것도 그리지 않고 깊이만 맨 마지막에 덮어써서, 불 켜진 등이 구멍 속 그늘로 어두워지지 않는다.
 */
const cover = new MeshBasicMaterial({ colorWrite: false, transparent: true });

/** 매입등 하나: 얇은 베젤 + 위로 좁아지는 반사갓 + 디퓨저 (천장면 = y 0, 아래를 봄) */
function Downlight({ x, z, kit, fx }: { x: number; z: number; kit: ReturnType<typeof useCeilingMaterials>; fx: boolean }) {
  const cone = useGeometry(() => insideOut(new CylinderGeometry(LENS, HOLE, RECESS, 36, 1, true)), []);
  const down: V3 = [Math.PI / 2, 0, 0];
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, -0.0012, 0]} rotation={down} material={paintMat('#f3f1ec', 0.35)}>
        <ringGeometry args={[HOLE - 0.004, BEZEL, 40]} />
      </mesh>
      <mesh geometry={cone} position={[0, RECESS / 2, 0]} material={kit.cone} />
      <mesh position={[0, RECESS - 0.001, 0]} rotation={down} material={kit.lens}>
        <circleGeometry args={[LENS, 32]} />
      </mesh>
      <mesh position={[0, -0.004, 0]} rotation={down} material={kit.halo} renderOrder={2}>
        <planeGeometry args={[0.62, 0.62]} />
      </mesh>
      {fx && (
        <mesh rotation={down} material={cover} renderOrder={50}>
          <circleGeometry args={[HOLE, 32]} />
        </mesh>
      )}
    </group>
  );
}

/** 슬림 라인등: 천장에 묻힌 직선 디퓨저 + 가는 테두리 */
function LineLight({ line, kit, fx }: { line: NonNullable<CeilingPlan['line']>; kit: ReturnType<typeof useCeilingMaterials>; fx: boolean }) {
  const L = line.length;
  const W = LINE_W;
  const trim = 0.005;
  const down: V3 = [Math.PI / 2, 0, 0];
  const rim = useGeometry(() => {
    const [a, b, c] = [L / 2, W / 2, LINE_RECESS];
    // 홈 옆면 네 개 (안쪽을 봄)
    return quadGeometry([
      [[-a, 0, -b], [a, 0, -b], [a, c, -b], [-a, c, -b]],
      [[a, 0, b], [-a, 0, b], [-a, c, b], [a, c, b]],
      [[-a, 0, b], [-a, 0, -b], [-a, c, -b], [-a, c, b]],
      [[a, 0, -b], [a, 0, b], [a, c, b], [a, c, -b]],
    ]);
  }, [L]);
  return (
    <group position={[line.x, 0, line.z]} rotation={[0, line.alongX ? 0 : Math.PI / 2, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, -0.0012, s * (W / 2 + trim / 2)]} rotation={down} material={paintMat('#f3f1ec', 0.35)}>
          <planeGeometry args={[L + trim * 2, trim]} />
        </mesh>
      ))}
      <mesh geometry={rim} material={kit.cone} />
      <mesh position={[0, LINE_RECESS, 0]} rotation={down} material={kit.lens}>
        <planeGeometry args={[L, W]} />
      </mesh>
      <mesh position={[0, -0.004, 0]} rotation={down} material={kit.halo} renderOrder={2}>
        <planeGeometry args={[L + 0.7, 0.75]} />
      </mesh>
      {fx && (
        <mesh rotation={down} material={cover} renderOrder={50}>
          <planeGeometry args={[L, W]} />
        </mesh>
      )}
    </group>
  );
}

export function Ceiling({ room, openings }: { room: Room; openings: Opening[] }) {
  const inside = useLook() === 'inside';
  const fx = useLookStore((s) => s.fx);
  const { type, coveOn } = useCeilingLight();
  // 창을 같은 벽 안에서 옮기는 동안에는 천장을 다시 만들지 않도록 커튼박스를 두는 벽만 비교
  const coveKey = coveWalls(room, openings, coveOn).join('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => ceilingPlan(room, openings, type, coveOn), [room, type, coveOn, coveKey]);
  const kit = useCeilingMaterials();
  const board = useGeometry(() => boardGeometry(plan), [plan]);
  const H = M(room.wallHeight);

  return (
    <group visible={inside}>
      <DecorLayer>
        <group position={[0, H, 0]}>
          <mesh geometry={board} material={kit.board} />
          <Merged>
            {plan.spots.map(([x, z], i) => (
              <Downlight key={i} x={x} z={z} kit={kit} fx={fx} />
            ))}
            {plan.line && <LineLight line={plan.line} kit={kit} fx={fx} />}
          </Merged>
        </group>
        {WALLS.map((w) => {
          const t = wallTransform(w, room);
          const length = M(t.length);
          const cove = plan.coves.includes(w);
          const [a, b] = NEIGHBORS[w];
          const trims: [number, number] = [plan.coves.includes(a) ? COVE_DEPTH : 0, plan.coves.includes(b) ? COVE_DEPTH : 0];
          const [from, to] = [trims[0], length - trims[1]];
          return (
            <group key={w} position={[...t.position]} rotation={[0, t.rotationY, 0]}>
              <group position={[0, H, 0]}>
                {cove ? (
                  <>
                    <CoveGroove length={length} trims={trims} glow={kit.cove} box={kit.box} />
                    {fx && (
                      <mesh position={[length / 2, 0, COVE_DEPTH / 2]} rotation={[Math.PI / 2, 0, 0]} material={cover} renderOrder={50}>
                        <planeGeometry args={[length, COVE_DEPTH]} />
                      </mesh>
                    )}
                  </>
                ) : (
                  <GapStrip from={from} to={to} material={kit.gap} />
                )}
              </group>
              {!cove && <CornerShade length={length} from={from} to={to} height={H} inset={SHADOW_GAP} material={kit.shade} />}
            </group>
          );
        })}
      </DecorLayer>
    </group>
  );
}
