import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { MeshStandardMaterial, type Mesh } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { isRoundRug } from '../../lib/furnitureSize';
import { canvasTexture, createPbrMaps, disposePbrMaps, drawRugPattern, rugWeaveTexture } from '../../lib/textures';
import { M } from './coords';
import { fabricMat } from './materials';
import { DecorLayer, PICK_LAYER, RBox } from './parts';
import { Turned, discProfile } from './pieces';

/** 러그 윗면 높이 (m): 문 스윙 표시(0.004) 위, 가구 접지 그림자(0.012) 아래 */
const TOP = 0.008;

/**
 * 직접 놓는 러그 (치수 cm). 가로와 세로가 같으면 원형.
 * 접지 그림자를 만들지 않도록 장식 레이어에 두고, 클릭은 보이지 않는 판정 면이 따로 받는다.
 * 무늬는 무채색으로 그려 두고 재질 색을 곱하므로 색을 바꿔도 직조와 테두리 띠가 남는다.
 */
export function Rug3D({ w, d, color = FURNITURE_CATALOG.rug.color }: { w: number; d: number; color?: string }) {
  const round = isRoundRug({ w, d });
  const maps = useMemo(() => {
    const spec = rugWeaveTexture();
    // 짜임 요철은 러그 크기와 상관없이 실 굵기가 같도록 미터 기준으로 반복
    const weave = createPbrMaps(spec, M(w) / spec.tileW, M(d) / spec.tileH);
    return { weave, map: canvasTexture(drawRugPattern(w, d, round)) };
  }, [w, d, round]);
  useEffect(
    () => () => {
      disposePbrMaps(maps.weave);
      maps.map.dispose();
    },
    [maps],
  );
  const material = useMemo(() => new MeshStandardMaterial({ map: maps.map, normalMap: maps.weave.normalMap, roughnessMap: maps.weave.roughnessMap, roughness: 1 }), [maps]);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => void material.color.set(color), [material, color]);

  const pick = useRef<Mesh>(null);
  useLayoutEffect(() => pick.current?.layers.set(PICK_LAYER), [round]);
  const edge = fabricMat(toneColor(color, -0.16));
  const face = round ? <circleGeometry args={[M(w) / 2 - 0.002, 72]} /> : <planeGeometry args={[M(w) - 0.004, M(d) - 0.004]} />;

  return (
    <>
      <DecorLayer>
        {round ? (
          <Turned profile={discProfile(M(w) / 2, 0, TOP - 0.0006, 0.002)} seg={72} material={edge} castShadow={false} />
        ) : (
          <RBox args={[M(w), TOP - 0.0006, M(d)]} radius={0.003} position={[0, (TOP - 0.0006) / 2, 0]} material={edge} castShadow={false} />
        )}
        <mesh position={[0, TOP, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} receiveShadow>
          {face}
        </mesh>
      </DecorLayer>
      <mesh ref={pick} position={[0, TOP, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={{ backdrop: true }}>
        {face}
        <meshBasicMaterial />
      </mesh>
    </>
  );
}
