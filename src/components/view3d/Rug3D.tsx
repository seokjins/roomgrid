import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { MeshStandardMaterial, type Mesh } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { isRoundRug } from '../../lib/furnitureSize';
import { canvasTexture, createPbrMaps, disposePbrMaps, drawRugPattern, fabricTexture } from '../../lib/textures';
import { M } from './coords';
import { fabricMat } from './materials';
import { DecorLayer, PICK_LAYER } from './parts';
import { roundedRect, useGeometry } from './pieces';
import { Skin } from './skin';
import type { Pt } from './sweep';

/** 러그 윗면 높이 (m) = 두께 0.9cm. 문 스윙 표시(0.004) 위, 가구 접지 그림자(0.0105) 아래 */
const TOP = 0.009;
/** 둘레를 감싼 오버로크 테두리의 반지름 (m) */
const CORD = 0.0043;
/** 소파 천의 직조보다 실이 굵은 정도 */
const THREAD = 2.4;
/** 네모난 러그의 귀를 굴린 반지름 (cm) */
const CORNER = 5;

/** 위에서 본 러그 둘레에서 inset 만큼 들어온 선 (m) */
const outline = (w: number, d: number, round: boolean, inset: number): Pt[] =>
  round
    ? Array.from({ length: 64 }, (_, i) => [Math.cos((i / 32) * Math.PI) * (w / 2 - inset), Math.sin((i / 32) * Math.PI) * (w / 2 - inset)])
    : roundedRect(w - inset * 2, d - inset * 2, M(CORNER) - inset, 6);

/** 짜인 천의 윗면: 테두리 옆에서는 눌려 낮아지고 그늘이 짐. 무늬 좌표는 러그 전체가 0~1 */
function pileGeometry(w: number, d: number, round: boolean) {
  const rings = ([[CORD * 1.3, 0.0062, 0.6], [0.011, 0.0083, 0.2], [0.022, TOP, 0]] as const).map(([inset, y, shade]) => ({ line: outline(w, d, round, inset), y, shade }));
  const n = rings[0].line.length;
  return new Skin()
    .grid(n, rings.length, (i, j) => {
      const { line, y, shade } = rings[Math.min(j, rings.length - 1)];
      const [x, z] = j < rings.length ? line[i % n] : [0, 0];
      return [x, y, z, x / w + 0.5, 0.5 - z / d, shade];
    })
    .build(0.5, false);
}

/** 둘레를 실로 촘촘히 감친 오버로크 테두리 */
function cordGeometry(w: number, d: number, round: boolean) {
  const turn = [-0.3, 0.1, 0.3, 0.5, 0.75, 1].map((k) => k * Math.PI);
  const rings = turn.map((a) => outline(w, d, round, CORD * (1 - Math.cos(a))));
  const n = rings[0].length;
  const run = [0];
  for (let i = 1; i <= n; i++) run.push(run[i - 1] + Math.hypot(rings[1][i % n][0] - rings[1][i - 1][0], rings[1][i % n][1] - rings[1][i - 1][1]));
  return new Skin()
    .grid(n, turn.length - 1, (i, j) => {
      const [x, z] = rings[j][i % n];
      return [x, CORD * (1 + Math.sin(turn[j])), z, run[i], turn[j] * CORD, j ? (j === turn.length - 1 ? 0.55 : 0) : 0.5];
    })
    .build(0.3);
}

/**
 * 직접 놓는 러그 (치수 cm). 가로와 세로가 같으면 원형.
 * 접지 그림자를 만들지 않도록 장식 레이어에 두고, 클릭은 보이지 않는 판정 면이 따로 받는다.
 * 무늬는 무채색으로 그려 두고 재질 색을 곱하므로 색을 바꿔도 직조와 테두리 띠가 남는다.
 */
export function Rug3D({ w, d, color = FURNITURE_CATALOG.rug.color }: { w: number; d: number; color?: string }) {
  const round = isRoundRug({ w, d });
  const maps = useMemo(() => {
    const spec = fabricTexture();
    // 짜임 요철은 러그 크기와 상관없이 실 굵기가 같도록 미터 기준으로 반복
    const weave = createPbrMaps(spec, M(w) / spec.tileW / THREAD, M(d) / spec.tileH / THREAD);
    return { weave, map: canvasTexture(drawRugPattern(w, d, round ? w / 2 : CORNER)) };
  }, [w, d, round]);
  useEffect(
    () => () => {
      disposePbrMaps(maps.weave);
      maps.map.dispose();
    },
    [maps],
  );
  // 광택 없는 직조 천 (거칠기 그림의 평균 0.93 × 1.02 = 0.95)
  const material = useMemo(() => new MeshStandardMaterial({ map: maps.map, normalMap: maps.weave.normalMap, roughnessMap: maps.weave.roughnessMap, roughness: 1.02 }), [maps]);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => void material.color.set(color), [material, color]);

  const pick = useRef<Mesh>(null);
  useLayoutEffect(() => pick.current?.layers.set(PICK_LAYER), [round]);
  const pile = useGeometry(() => pileGeometry(M(w), M(d), round), [w, d, round]);
  const cord = useGeometry(() => cordGeometry(M(w), M(d), round), [w, d, round]);

  return (
    <>
      <DecorLayer>
        <mesh geometry={pile} material={material} receiveShadow />
        <mesh geometry={cord} material={fabricMat(toneColor(color, -0.16))} receiveShadow />
      </DecorLayer>
      <mesh ref={pick} position={[0, TOP, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={{ backdrop: true }}>
        {round ? <circleGeometry args={[M(w) / 2, 48]} /> : <planeGeometry args={[M(w), M(d)]} />}
        <meshBasicMaterial />
      </mesh>
    </>
  );
}
