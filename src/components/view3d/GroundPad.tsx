import { useEffect, useMemo } from 'react';
import { ShaderMaterial, Vector2 } from 'three';
import type { Room } from '../../types/layout';
import { FLOOR_Y, M } from './coords';
import { useLook } from './look';
import { DecorLayer } from './parts';
import { WALL_T } from './wallMarks';

/** 받침 슬래브 아랫면의 높이 (RoomShell 의 슬래브와 맞춤) */
const Y = FLOOR_Y - 0.143;
/** 받침 밖으로 그늘이 번지는 거리 (m) */
const SPREAD = 1.1;

/** 전체뷰에서 방 모형 아래에 깔리는 부드러운 그림자: 배경에 떠 있지 않고 탁자 위에 놓인 모형처럼 보이게 */
export function GroundPad({ room }: { room: Room }) {
  const inside = useLook() === 'inside';
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uHalf: { value: new Vector2() }, uSpread: { value: SPREAD } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec2 uHalf;
          uniform float uSpread;
          varying vec2 vAt;
          void main() {
            float away = clamp(length(max(abs(vAt) - uHalf, 0.0)) / uSpread, 0.0, 1.0);
            // 바로 옆은 짙게, 멀어질수록 넓고 옅게
            float shade = 0.2 * pow(1.0 - away, 3.0) + 0.2 * exp(-away * 16.0) * (1.0 - away);
            gl_FragColor = vec4(0.06, 0.05, 0.045, shade);
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const [w, d] = [M(room.width) + WALL_T * 2 + 0.08, M(room.depth) + WALL_T * 2 + 0.08];
  material.uniforms.uHalf.value.set(w / 2, d / 2);
  return (
    <DecorLayer>
      <mesh visible={!inside} position={[0, Y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={-1} raycast={() => null}>
        <planeGeometry args={[w + SPREAD * 2, d + SPREAD * 2]} />
      </mesh>
    </DecorLayer>
  );
}
