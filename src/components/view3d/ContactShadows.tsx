import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget } from 'three';
import { useLookStore } from './look';
import { DRAG_EVERY, isDragging, markBaked } from './shadowUpdate';

/**
 * 가구 밑 접지 그림자(AO). drei ContactShadows 와 같은 방식(바닥에서 위를 올려다본 높이 맵을 흐리게)이되
 *  - 바닥에 가장 가까운 면이 항상 이기도록 깊이 판정을 켜서, 다리·받침이 위쪽 상판에 덮여 옅어지지 않고
 *  - 방 바닥 크기에 정확히 맞춰 받침 바깥으로 그림자가 새지 않으며, 번짐 폭을 실제 길이(m)로 지정하고
 *  - 크기가 바뀌거나 사라질 때 렌더 타깃을 해제한다.
 * 넓게 번지는 주변 그늘과 짙은 접점 그늘을 한 장의 두 채널(r = 주변, g = 접점)에 함께 굽는다.
 * 배치가 바뀔 때만 다시 구우므로 매 프레임 비용은 바닥 판 한 장을 덧칠하는 것뿐이다.
 */

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** 9×2 탭 가우시안. uStep = 한 탭의 UV 간격 (xy = 주변, zw = 접점. 각각 가로 또는 세로) */
const BLUR_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uStep;
varying vec2 vUv;
void main() {
  vec2 sum = texture2D(uMap, vUv).rg * 0.12;
  float total = 0.12;
  for (int i = 1; i <= 9; i++) {
    float f = float(i) / 9.0;
    float w = 0.12 * exp(-f * f * 4.0);
    vec4 d = uStep * float(i);
    sum.r += (texture2D(uMap, vUv + d.xy).r + texture2D(uMap, vUv - d.xy).r) * w;
    sum.g += (texture2D(uMap, vUv + d.zw).g + texture2D(uMap, vUv - d.zw).g) * w;
    total += 2.0 * w;
  }
  gl_FragColor = vec4(sum / total, 0.0, 1.0);
}`;

/** 바닥에서 가까울수록 진하게 */
const HEIGHT_VERT = /* glsl */ `varying float vY; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`;
const HEIGHT_FRAG = /* glsl */ `
uniform float uFloor;
uniform vec2 uReach;
varying float vY;
void main() {
  vec2 k = clamp(1.0 - (vY - uFloor) / uReach, 0.0, 1.0);
  gl_FragColor = vec4(pow(k, vec2(1.15)), 0.0, 1.0);
}`;

const SHOW_VERT = /* glsl */ `
uniform mat4 uProject;
varying vec2 vMap;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vMap = (uProject * p).xy * 0.5 + 0.5;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
const SHOW_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform vec2 uOpacity;
varying vec2 vMap;
void main() {
  // 두 그늘을 차례로 덧칠한 것과 같은 진하기
  vec2 through = 1.0 - texture2D(uMap, vMap).rg * uOpacity;
  gl_FragColor = vec4(uColor, 1.0 - through.r * through.g);
  #include <colorspace_fragment>
}`;

interface Shade {
  /** 바닥에서 이 높이(m)까지의 물체만 그늘을 만듦 */
  reach: number;
  /** 번짐 폭 (m) */
  blur: number;
  opacity: number;
}

interface Props {
  /** 바닥 높이 (월드 y) */
  floorY: number;
  /** 그림자 판을 띄우는 높이 (러그 위) */
  lift: number;
  /** 방 가로·세로 (m) */
  width: number;
  depth: number;
  /** 바닥의 한가운데 (m). 베란다가 붙으면 방 중심에서 비켜남 */
  center?: readonly [number, number];
  /** 가구 주변으로 넓게 번지는 그늘 */
  around: Shade;
  /** 다리·받침이 바닥에 닿는 자리의 짙은 그늘 */
  contact: Shade;
  resolution: number;
  color?: string;
}

export function ContactShadows({ floorY, lift, width, depth, center = [0, 0], around, contact, resolution, color = '#120e0a' }: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  // 다시 렌더될 때마다(= 배치·방·화질이 바뀔 때) 두 프레임 동안 새로 구움
  const pending = useRef(0);
  pending.current = 2;
  const baked = useRef({ at: -Infinity, passed: 0 });

  const kit = useMemo(() => {
    const quad = new Mesh(new PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    const quadScene = new Scene();
    quadScene.add(quad);
    const camera = new OrthographicCamera();
    camera.up.set(0, 0, 1);
    return {
      quad,
      quadScene,
      camera,
      height: new ShaderMaterial({ vertexShader: HEIGHT_VERT, fragmentShader: HEIGHT_FRAG, side: DoubleSide, uniforms: { uFloor: { value: 0 }, uReach: { value: new Vector2(1, 1) } } }),
      blur: new ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uStep: { value: new Vector4() } } }),
      show: new ShaderMaterial({
        vertexShader: SHOW_VERT,
        fragmentShader: SHOW_FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uMap: { value: null }, uColor: { value: new Color() }, uOpacity: { value: new Vector2(1, 1) }, uProject: { value: new Matrix4() } },
      }),
    };
  }, []);
  const targets = useMemo(
    () => [0, 1].map((i) => new WebGLRenderTarget(resolution, resolution, { depthBuffer: i === 0, generateMipmaps: false })),
    [resolution],
  );
  useEffect(
    () => () => {
      kit.quad.geometry.dispose();
      kit.height.dispose();
      kit.blur.dispose();
      kit.show.dispose();
    },
    [kit],
  );
  useEffect(() => () => targets.forEach((t) => t.dispose()), [targets]);

  kit.show.uniforms.uColor.value.set(color);
  kit.show.uniforms.uOpacity.value.set(around.opacity, contact.opacity);

  useFrame(() => {
    if (pending.current <= 0) return;
    // 가구를 끌어 매 프레임 바뀌는 동안에는 몇 프레임에 한 번만 구움. 멈추면 마지막 자리로 다시 구움
    const now = performance.now();
    const b = baked.current;
    if (isDragging() && useLookStore.getState().shot === null && (++b.passed < DRAG_EVERY.frames || now - b.at < DRAG_EVERY.ms)) return;
    baked.current = { at: now, passed: 0 };
    markBaked();
    pending.current--;

    const { camera, quad, quadScene } = kit;
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = depth / 2;
    camera.bottom = -depth / 2;
    camera.near = 0;
    camera.far = Math.max(around.reach, contact.reach);
    camera.position.set(center[0], floorY + 0.0005, center[1]);
    camera.lookAt(center[0], floorY + 1, center[1]);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    kit.show.uniforms.uProject.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    kit.height.uniforms.uFloor.value = floorY;
    kit.height.uniforms.uReach.value.set(around.reach, contact.reach);

    const prevTarget = gl.getRenderTarget();
    const prevColor = gl.getClearColor(new Color());
    const prevAlpha = gl.getClearAlpha();
    const prevOverride = scene.overrideMaterial;
    const prevBackground = scene.background;
    gl.setClearColor('#000000', 1);
    scene.overrideMaterial = kit.height;
    scene.background = null;
    gl.setRenderTarget(targets[0]);
    gl.clear();
    gl.render(scene, camera);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBackground;

    // 넓게 한 번, 좁게 한 번 더 흐려 줄무늬 없이 부드럽게
    quad.material = kit.blur;
    for (const k of [1, 0.45]) {
      for (const axis of [0, 1]) {
        const step = k / 9 / (axis === 0 ? width : depth);
        kit.blur.uniforms.uMap.value = targets[axis].texture;
        kit.blur.uniforms.uStep.value.set(0, 0, 0, 0).setComponent(axis, around.blur * step).setComponent(axis + 2, contact.blur * step);
        gl.setRenderTarget(targets[1 - axis]);
        gl.render(quadScene, camera);
      }
    }
    kit.show.uniforms.uMap.value = targets[0].texture;
    gl.setRenderTarget(prevTarget);
    gl.setClearColor(prevColor, prevAlpha);
  });

  // 장식 레이어와 같은 이유로 클릭 판정에서 제외 (바닥 전체를 덮는 판)
  return (
    <mesh position={[center[0], floorY + lift, center[1]]} rotation={[-Math.PI / 2, 0, 0]} material={kit.show} renderOrder={1} layers={1} raycast={() => null}>
      <planeGeometry args={[width, depth]} />
    </mesh>
  );
}
