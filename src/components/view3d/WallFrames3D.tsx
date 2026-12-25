import { useEffect, useMemo } from 'react';
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, MeshStandardMaterial, Shape, Vector2 } from 'three';
import { drawArtwork } from '../../lib/artwork';
import { frameColor } from '../../lib/colors';
import { canvasTexture, createTexture, softSpotTexture } from '../../lib/textures';
import { wallLift } from '../../lib/wallRelief';
import type { ArtStyle, Room, WallFrame } from '../../types/layout';
import { M, wallSpan, wallTransform } from './coords';
import { useLookStore } from './look';
import { artGlassMat, boardMat, paintMat, paperMaps } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide } from './parts';
import { useGeometry } from './pieces';
import { SelectedOutline, WallGuide, WallPick, type Hole } from './wallMarks';
import { usePatternOf } from './wallPattern';

/** 벽면에서 띄운 거리 · 프레임 두께 (m) */
const LIFT = 0.005;
const DEPTH = 0.026;

/** 그림 텍스처와 재질: 그림 종류나 비율이 바뀔 때만 다시 그리고, 바뀌거나 사라지면 GPU 메모리에서 해제 */
function useArtwork(style: ArtStyle, aspect: number) {
  const art = useMemo(() => {
    const map = canvasTexture(drawArtwork(style, aspect));
    return { map, material: new MeshStandardMaterial({ map, ...paperMaps(), normalScale: new Vector2(0.1, 0.1), roughness: 0.82 }) };
  }, [style, aspect]);
  useEffect(
    () => () => {
      art.map.dispose();
      art.material.dispose();
    },
    [art],
  );
  return art.material;
}

/** 벽에 번지는 부드러운 그림자. 모서리 번짐 폭이 액자 크기와 상관없이 같도록 아홉 칸으로 나눔 */
function WallShadow({ w, h }: { w: number; h: number }) {
  const blur = 0.05;
  const geometry = useGeometry(() => {
    const xs = [-w / 2 - blur, -w / 2 + blur * 0.6, w / 2 - blur * 0.6, w / 2 + blur];
    const ys = [-h / 2 - blur, -h / 2 + blur * 0.6, h / 2 - blur * 0.6, h / 2 + blur];
    const t = [0, 0.5, 0.5, 1];
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(ys.flatMap((y) => xs.flatMap((x) => [x, y, 0])), 3));
    g.setAttribute('normal', new Float32BufferAttribute(ys.flatMap(() => xs.flatMap(() => [0, 0, 1])), 3));
    g.setAttribute('uv', new Float32BufferAttribute(t.flatMap((v) => t.flatMap((u) => [u, v])), 2));
    g.setIndex([0, 1, 2].flatMap((j) => [0, 1, 2].flatMap((i) => [j * 4 + i, j * 4 + i + 1, j * 4 + i + 5, j * 4 + i, j * 4 + i + 5, j * 4 + i + 4])));
    return g;
  }, [w, h]);
  const alphaMap = useMemo(() => createTexture(softSpotTexture(), 1, 1, 0, false), []);
  useEffect(() => () => alphaMap.dispose(), [alphaMap]);
  return (
    <mesh geometry={geometry} position={[0, -0.014, 0.002]} renderOrder={1}>
      <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={0.34} depthWrite={false} />
    </mesh>
  );
}

/** 네 귀를 45° 로 맞댄 몰딩. 위·아래와 좌·우를 따로 만들어 나뭇결이 변의 길이 방향을 따라감 */
function Moulding({ w, h, bar, color }: { w: number; h: number; bar: number; color: string }) {
  const bevel = 0.0025;
  // 긴 변(len)과 안쪽 변의 자리(half - bar)로 만든 사다리꼴 두 개를 마주 보게 세움.
  // 모서리 굴림만큼 바깥으로 불어나므로 미리 안쪽으로 당겨 둠 (45° 뾰족한 귀는 2.414배, 안쪽 135° 귀는 0.414배)
  const pair = (len: number, half: number, vertical: boolean) => {
    const parts = [1, -1].map((s) => {
      const at = (along: number, across: number): Vector2 => (vertical ? new Vector2(across * s, -along * s) : new Vector2(along * s, across * s));
      const shape = new Shape([
        at(-len / 2 + bevel * 2.414, half - bevel),
        at(-len / 2 + bar + bevel * 0.414, half - bar + bevel),
        at(len / 2 - bar - bevel * 0.414, half - bar + bevel),
        at(len / 2 - bevel * 2.414, half - bevel),
      ]);
      return new ExtrudeGeometry(shape, { depth: DEPTH - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
    });
    parts.forEach((g) => g.translate(0, 0, LIFT + bevel));
    return parts;
  };
  const geometries = useMemo(() => ({ rows: pair(w, h / 2, false), sides: pair(h, w / 2, true) }), [w, h, bar]);
  useEffect(() => () => [...geometries.rows, ...geometries.sides].forEach((g) => g.dispose()), [geometries]);
  return (
    <>
      {geometries.rows.map((g, i) => (
        <mesh key={`r${i}`} geometry={g} material={boardMat(color)} castShadow receiveShadow />
      ))}
      {geometries.sides.map((g, i) => (
        <mesh key={`s${i}`} geometry={g} material={boardMat(color, true)} castShadow receiveShadow />
      ))}
    </>
  );
}

/** 액자 하나: 네 변 몰딩 + 매트 보드 여백 + 그림 + 유리. 원점 = 액자 가운데, +z = 방 안쪽 */
function FrameBody({ frame }: { frame: WallFrame }) {
  const w = M(frame.width);
  const h = M(frame.height);
  const short = Math.min(w, h);
  const bar = Math.min(0.026, Math.max(0.015, short * 0.045));
  const inner = { w: w - bar * 2, h: h - bar * 2 };
  const margin = Math.min(0.09, Math.max(0.03, short * 0.13));
  const art = { w: inner.w - margin * 2, h: inner.h - margin * 2 };
  const print = useArtwork(frame.artStyle, art.w / art.h);

  return (
    <>
      <WallShadow w={w} h={h} />
      <Merged>
        <Moulding w={w} h={h} bar={bar} color={frameColor(frame)} />
        <RBox args={[w - 0.012, h - 0.012, 0.008]} radius={0.002} position={[0, 0, LIFT + 0.004]} material={paintMat('#b9ab95', 0.9)} castShadow={false} />
      </Merged>
      {/* 매트 보드 + 그림 둘레의 비스듬히 잘린 단면 */}
      <mesh position={[0, 0, LIFT + 0.0095]} material={paintMat('#f6f3ec', 0.9)} receiveShadow>
        <planeGeometry args={[inner.w + 0.004, inner.h + 0.004]} />
      </mesh>
      <mesh position={[0, 0, LIFT + 0.01]} material={paintMat('#d3cdc1', 0.9)}>
        <planeGeometry args={[art.w + 0.007, art.h + 0.007]} />
      </mesh>
      <mesh position={[0, 0, LIFT + 0.0105]} material={print} receiveShadow>
        <planeGeometry args={[art.w, art.h]} />
      </mesh>
      <mesh position={[0, 0, LIFT + 0.017]} material={artGlassMat()} renderOrder={2}>
        <planeGeometry args={[inner.w, inner.h]} />
      </mesh>
    </>
  );
}

interface Props {
  room: Room;
  frames: WallFrame[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** 잘린 벽 가이드·선택 테두리 표시 (4컷 캡처 중에는 false) */
  showGuides: boolean;
}

/** 벽걸이 액자들. 벽이 잘려 안 보일 때는 문·창문처럼 자리만 반투명 가이드로 보이고 눌러서 선택할 수 있음 */
export function WallFrames3D({ room, frames, selectedId, onSelect, showGuides }: Props) {
  const marks = useLookStore((s) => s.marks);
  const patternOf = usePatternOf();
  return (
    <>
      {frames.map((f) => {
        const t = wallTransform(f.wall, room);
        const [u0, u1] = wallSpan(f.offset, f.width, t.length, t.flip);
        // 루버·몰딩이 있는 벽에서는 그 앞에 걸림
        const lift = M(wallLift(patternOf(f.wall)));
        const hole: Hole = { u0, u1, v0: f.mountHeight, v1: f.mountHeight + f.height };
        return (
          <group key={f.id}>
            <WallSide position={t.position} rotationY={t.rotationY}>
              <DecorLayer>
                <group position={[M((u0 + u1) / 2), M((hole.v0 + hole.v1) / 2), lift]}>
                  <FrameBody frame={f} />
                </group>
              </DecorLayer>
            </WallSide>
            {showGuides && (
              <WallSide position={t.position} rotationY={t.rotationY} invert>
                <DecorLayer>
                  <WallGuide kind="frame" hole={hole} />
                </DecorLayer>
              </WallSide>
            )}
            <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
              <WallPick id={f.id} hole={hole} onSelect={onSelect} />
              {f.id === selectedId && showGuides && marks && (
                <DecorLayer>
                  <SelectedOutline hole={hole} margin={0.035} />
                </DecorLayer>
              )}
            </group>
          </group>
        );
      })}
    </>
  );
}
