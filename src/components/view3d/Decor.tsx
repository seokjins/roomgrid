import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { getFloor } from '../../data/interiorCatalog';
import { pickFrameSpots, pickPlantSpot, pickRugRect, type FrameSpot } from '../../lib/decor';
import { createPbrMaps, createTexture, disposePbrMaps, rugTexture, rugWeaveTexture, seedOf } from '../../lib/textures';
import type { Furniture, InteriorSettings, Opening, Room } from '../../types/layout';
import { M, toWorld, wallTransform } from './coords';
import { paintMat, posterMat, woodMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide } from './parts';
import { Plant } from './Plant';

/** 침대(또는 책상) 아래에 깔리는 패브릭 러그 */
function Rug({ rect, room }: { rect: { x: number; y: number; w: number; h: number }; room: Room }) {
  const s = rugTexture(Math.round(rect.w), Math.round(rect.h), '#e2d6c3', '#a3826a');
  const map = useMemo(() => createTexture(s), [s]);
  useEffect(() => () => map.dispose(), [map]);
  // 짜임 요철은 러그 크기와 상관없이 실 굵기가 같도록 미터 기준으로 반복
  const weave = useMemo(() => {
    const spec = rugWeaveTexture();
    return createPbrMaps(spec, M(rect.w) / spec.tileW, M(rect.h) / spec.tileH);
  }, [rect.w, rect.h]);
  useEffect(() => () => disposePbrMaps(weave), [weave]);
  // JSX 로 넣은 텍스처는 R3F 가 모두 색(sRGB)으로 바꾸므로, 노멀·거칠기 맵이 있는 재질은 직접 만듦
  const material = useMemo(() => new MeshStandardMaterial({ map, normalMap: weave.normalMap, roughnessMap: weave.roughnessMap, roughness: 1 }), [map, weave]);
  useEffect(() => () => material.dispose(), [material]);
  const [x, z] = toWorld(rect.x + rect.w / 2, rect.y + rect.h / 2, room);
  const w = M(rect.w);
  const d = M(rect.h);
  return (
    // 장식 레이어: 바닥에 붙은 러그 자체는 접지 그림자를 만들지 않고, 위에 놓인 가구 그늘만 받음
    <DecorLayer>
    <group position={[x, 0, z]}>
      <RBox args={[w, 0.009, d]} radius={0.004} position={[0, 0.0045, 0]} material={paintMat('#cbbda8', 0.95)} castShadow={false} />
      <mesh position={[0, 0.0095, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} receiveShadow>
        <planeGeometry args={[w - 0.004, d - 0.004]} />
      </mesh>
    </group>
    </DecorLayer>
  );
}

/** 벽에 거는 미니멀 액자 (원목/블랙 프레임 + 매트 + 포스터) */
function WallFrame({ spot, room }: { spot: FrameSpot; room: Room }) {
  const t = wallTransform(spot.wall, room);
  const u = t.flip ? t.length - spot.offset : spot.offset;
  const fw = M(spot.width);
  const fh = M(spot.height);
  const frameMat = spot.variant === 1 ? paintMat('#1f1d1b', 0.5) : woodMat('#a27b52', true);
  return (
    <WallSide position={t.position} rotationY={t.rotationY}>
      <DecorLayer>
        <group position={[M(u), 1.55, 0]}>
          <RBox args={[fw, fh, 0.025]} radius={0.004} position={[0, 0, 0.0125]} material={frameMat} />
          <mesh position={[0, 0, 0.0255]} material={paintMat('#faf8f4', 0.8)} receiveShadow>
            <planeGeometry args={[fw - 0.036, fh - 0.036]} />
          </mesh>
          <mesh position={[0, 0, 0.026]} material={posterMat(spot.variant)} receiveShadow>
            <planeGeometry args={[fw - 0.11, fh - 0.11]} />
          </mesh>
        </group>
      </DecorLayer>
    </WallSide>
  );
}

interface Props {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  interior: InteriorSettings;
  /** 직접 건 액자가 있는지 */
  hasFrames: boolean;
}

/** 가구 배치를 피해 자동으로 놓이는 러그·화분·액자. 같은 종류를 직접 놓으면 자동 소품은 치움 */
export function Decor({ room, openings, furniture, interior, hasFrames }: Props) {
  const rug = useMemo(() => pickRugRect(room, furniture), [room, furniture]);
  const plant = useMemo(() => pickPlantSpot(room, openings, furniture), [room, openings, furniture]);
  const frames = useMemo(() => pickFrameSpots(room, openings, furniture), [room, openings, furniture]);
  const own = (type: Furniture['type']) => furniture.some((f) => f.type === type);
  const showRug = rug && getFloor(interior.floorId).pattern !== 'carpet' && !own('rug');
  const plantPos = plant && !own('plant') ? toWorld(plant.x, plant.y, room) : null;

  return (
    <>
      {showRug && <Rug key={`${rug.w}x${rug.h}`} rect={rug} room={room} />}
      {plantPos && (
        <group position={[plantPos[0], 0, plantPos[1]]} rotation={[0, 0.6, 0]}>
          <Merged>
            <Plant seed={seedOf('floor-plant')} scale={1.15} potColor="#d8cfc2" />
          </Merged>
        </group>
      )}
      {!hasFrames && frames.map((f, i) => <WallFrame key={`${f.wall}-${i}`} spot={f} room={room} />)}
    </>
  );
}
