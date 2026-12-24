import { useEffect, useLayoutEffect, useMemo } from 'react';
import { ShaderMaterial } from 'three';
import { SKY_GLSL, setSky, skyUniforms } from '../../lib/sky';
import type { TraceTag } from '../../lib/trace/tags';
import { useLayoutStore } from '../../store/layoutStore';
import { M } from './coords';
import { useLook } from './look';
import type { V3 } from './parts';
import { WALL_T, type Hole } from './wallMarks';

/**
 * 실내뷰에서 창밖으로 보이는 하늘과 먼 동네 풍경 (그림은 lib/sky).
 * 창 바깥면에 그리지만 색은 시선 방향으로 정하므로, 방 안을 걸으면 먼 풍경처럼 천천히 따라 움직인다.
 */

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec2 vOut;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vWorld = p.xyz;
  vOut = -normalize(modelMatrix[2].xz); // 창이 바깥을 보는 쪽
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAG = /* glsl */ `
${SKY_GLSL}
varying vec3 vWorld;
varying vec2 vOut;
void main() {
  gl_FragColor = vec4(skyColor(normalize(vWorld - cameraPosition), vOut), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // 가장 먼 깊이로 기록: 커튼·블라인드 살의 접촉 음영(N8AO)이 하늘에 얼룩으로 묻지 않게
  gl_FragDepth = 1.0;
}`;

/** 시간대에 맞춰 바뀌는 하늘 재질 */
function useSkyMaterial() {
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const material = useMemo(() => new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: skyUniforms() }), []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => setSky(material.uniforms, hour, facing), [material, hour, facing]);
  return material;
}

/** 실사 렌더에서 하늘빛이 드는 자리라는 표시 */
const SKY_PLANE: { trace: TraceTag } = { trace: 'window' };

/** 창 구멍 하나를 채우는 창밖 풍경 (벽 로컬). 실내뷰에서만 보임 */
export function InteriorSky({ hole }: { hole: Hole }) {
  const inside = useLook() === 'inside';
  const material = useSkyMaterial();
  const position: V3 = [M(hole.u0 + hole.u1) / 2, M(hole.v0 + hole.v1) / 2, -WALL_T - 0.004];
  return (
    <mesh visible={inside} position={position} material={material} userData={SKY_PLANE}>
      <planeGeometry args={[M(hole.u1 - hole.u0), M(hole.v1 - hole.v0)]} />
    </mesh>
  );
}
