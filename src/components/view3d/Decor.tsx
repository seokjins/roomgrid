import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { getFloor } from '../../data/interiorCatalog';
import { pickRugRect } from '../../lib/decor';
import { createPbrMaps, createTexture, disposePbrMaps, rugTexture, rugWeaveTexture } from '../../lib/textures';
import { roomItems } from '../../lib/veranda';
import type { Furniture, InteriorSettings, Room } from '../../types/layout';
import { M, toWorld } from './coords';
import { paintMat } from './materials';
import { DecorLayer, RBox } from './parts';

/** 책상 아래에 깔리는 패브릭 러그 */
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

interface Props {
  room: Room;
  furniture: Furniture[];
  interior: InteriorSettings;
}

/** 침대가 없는 방의 책상 아래에 자동으로 깔리는 러그. 액자와 화분은 직접 놓은 것만 보임 */
export function Decor({ room, furniture, interior }: Props) {
  const rug = useMemo(() => pickRugRect(room, roomItems(furniture, room)), [room, furniture]);
  if (!rug || getFloor(interior.floorId).pattern === 'carpet' || furniture.some((f) => f.type === 'rug')) return null;
  return <Rug key={`${rug.w}x${rug.h}`} rect={rug} room={room} />;
}
