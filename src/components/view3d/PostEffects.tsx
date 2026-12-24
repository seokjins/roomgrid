import { useThree } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode, type EffectComposer as Composer } from 'postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import { ACESFilmicToneMapping, Material, Mesh, PlaneGeometry, Scene, Texture, Vector2, WebGLRenderTarget, type ShaderMaterial } from 'three';
import { setPipeline, stillFor, useLookStore } from './look';
import { compileForEffects, whenReady } from './warm';

/** 이 시간이 지나도 셰이더가 준비되지 않으면 기다리지 않고 켬 (ms) */
const MAX_WAIT = 20_000;
/**
 * 셰이더가 준비된 뒤 켤 때까지: 그래픽 드라이버가 마무리할 시간을 주고(rest), 처음 켜는 순간의 짧은 멈춤이
 * 느껴지지 않게 화면이 잠깐 멈춰 있을 때(still) 켬. 계속 움직이고 있으면 limit 까지만 기다림 (ms)
 */
const START = { rest: 1200, still: 350, limit: 6000 };

/**
 * 멈춘 화면과 사진의 가장자리 다듬기(MSAA) 표본 수. 내장 GPU 에서는 후처리 전체보다 이 값이 더 무거워
 * (1406×680 기준 AO·블룸 8ms, MSAA 4 는 29ms) 움직이는 동안에는 끈다.
 */
const SAMPLES = 4;

/**
 * 천장·벽·가구 모서리의 접촉 음영 (단위 m). falloff 를 아주 짧게 잡아, 벽에서 떨어진 가구 뒤로
 * 검은 테두리가 번지지 않고 정말 맞닿은 자리만 묵직하게 가라앉는다.
 */
const AO = { aoRadius: 0.3, distanceFalloff: 0.13, intensity: 3, color: '#1d140d' } as const;
/** 조명·창문처럼 흰색보다 밝은(1.0 이상) 곳에만 생기는 아주 옅은 빛 번짐 */
const GLOW = { luminanceThreshold: 1.12, luminanceSmoothing: 0.2, intensity: 0.26, radius: 0.68 } as const;
/** 톤매핑 뒤의 미세 색보정: 뿌연 회색을 걷고 흰 벽과 원목 색을 또렷하게 */
const GRADE = { contrast: 0.07, brightness: 0.012, saturation: 0.07 } as const;

/** 객체가 품고 있는 재질을 모두 찾음 (패스 → 효과 → 안쪽 패스) */
function findMaterials(value: unknown, out: Set<Material>, seen = new Set<object>(), depth = 0) {
  if (!value || typeof value !== 'object' || seen.has(value) || depth > 6) return;
  seen.add(value);
  if (value instanceof Material) out.add(value);
  else if (value instanceof Mesh) findMaterials(value.material, out, seen, depth + 1);
  else if (value instanceof Scene || value instanceof Texture || value instanceof WebGLRenderTarget || ArrayBuffer.isView(value)) return;
  else for (const v of value instanceof Map || value instanceof Set ? value.values() : Object.values(value)) findMaterials(v, out, seen, depth + 1);
}

/** 후처리 패스가 쓰는 셰이더도 미리 컴파일 (처음 켜는 순간 화면이 멈추지 않게) */
function compilePasses(composer: Composer, compile: (scene: Scene, onScreen: boolean) => void) {
  // 첫 패스는 방을 그대로 그리는 RenderPass 라 따로 준비할 셰이더가 없음
  const passes = composer.passes.slice(1);
  const last = passes[passes.length - 1]?.fullscreenMaterial;
  const materials = new Set<Material>();
  passes.forEach((p) => findMaterials(p, materials));
  const plane = new PlaneGeometry(2, 2);
  for (const onScreen of [false, true]) {
    const scene = new Scene();
    for (const m of materials) if ((m === last) === onScreen) scene.add(new Mesh(plane, m));
    compile(scene, onScreen);
  }
  plane.dispose();
}

/**
 * 절반 해상도 음영을 원래 크기로 되돌릴 때, 화면 맨 위·오른쪽 끝에서 버퍼 바깥(값 0)을 읽어
 * 어두운 줄이 생기는 것을 막음: 읽는 자리를 버퍼 안으로 제한
 */
function keepInside(ao: object | null) {
  const material = (ao as { effectCompositerQuad?: { material?: ShaderMaterial } } | null)?.effectCompositerQuad?.material;
  const read = 'vec2 pUv = vec2(p) / (resolution * 0.5);';
  const limit = 'p = clamp(p, ivec2(0), ivec2(resolution * 0.5) - 1);';
  if (!material?.fragmentShader || material.fragmentShader.includes(limit)) return;
  material.fragmentShader = material.fragmentShader.replace(read, `${limit} ${read}`);
  material.needsUpdate = true;
}

/** 끌 때 후처리용 버퍼·재질의 그래픽 메모리를 바로 돌려줌 (다시 켜면 three 가 새로 만듦) */
function release(composer: Composer, ao: object | null) {
  composer.inputBuffer.dispose();
  composer.outputBuffer.dispose();
  if (!ao) return;
  for (const v of Object.values(ao)) if (v instanceof WebGLRenderTarget || v instanceof Texture) v.dispose();
  const materials = new Set<Material>();
  findMaterials(ao, materials);
  materials.forEach((m) => m.dispose());
}

/**
 * 고화질 실내뷰의 후처리: 접촉 음영(N8AO) → 은은한 블룸 → ACES 톤매핑 → 미세 색보정.
 * 톤매핑은 마지막에 한 번만 적용한다(후처리 버퍼에는 three 가 톤매핑을 넣지 않음). 노출은 시간대별 값을 그대로 쓴다.
 * 여기서는 준비만 하고, 화면은 InsideLoop·CaptureBridge 가 drawFrame 으로 그린다. 준비되기 전에는 기본 렌더러로 보인다.
 */
export default function PostEffects({ onFail }: { onFail: (error: unknown) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const composer = useRef<Composer>(null);
  const ao = useRef<object>(null);

  useEffect(() => {
    const c = composer.current;
    if (!c) return;
    // EffectComposer 가 렌더러에서 끄는 자동 지우기·톤매핑을 되돌림: 기본 렌더러로 그리는 화면이 달라지지 않게
    // (후처리 버퍼에 그릴 때는 어차피 톤매핑이 들어가지 않음)
    const restore = () => {
      gl.autoClear = true;
      gl.toneMapping = ACESFilmicToneMapping;
    };
    const size = new Vector2();
    const start = () => {
      setPipeline({
        render: (sharp) => {
          gl.autoClear = true;
          // 방을 그리는 버퍼만 MSAA 로 (화면 전체를 덮는 후처리 패스에는 효과가 없음)
          const samples = sharp ? SAMPLES : 0;
          if (c.inputBuffer.samples !== samples) {
            c.inputBuffer.samples = samples;
            c.inputBuffer.dispose();
          }
          // 해상도가 바뀌었으면 후처리 버퍼도 같은 크기로 (캔버스 크기는 그대로 두고 버퍼만 맞춤)
          const { width, height } = gl.domElement;
          if (c.inputBuffer.width !== width || c.inputBuffer.height !== height) {
            gl.getSize(size);
            c.setSize(size.x, size.y, false);
          }
          c.render(0);
        },
        fail: onFail,
      });
      useLookStore.setState({ fx: true });
    };
    restore();
    let timer = 0;
    let cancel = () => {};
    try {
      keepInside(ao.current);
      compileForEffects(gl, scene, camera);
      compilePasses(c, (s, onScreen) => (onScreen ? gl.compile(s, camera) : compileForEffects(gl, s, camera)));
      cancel = whenReady(gl, MAX_WAIT, () => {
        const ready = performance.now();
        timer = window.setTimeout(function wait() {
          const waited = performance.now() - ready;
          // 사진·4컷 시트를 찍으려고 기다리는 중이면 바로 켬
          const now = useLookStore.getState().shot !== null || (waited > START.rest && stillFor() > START.still) || waited > START.limit;
          if (now) start();
          else timer = window.setTimeout(wait, 60);
        }, 0);
      });
    } catch (e) {
      onFail(e);
    }
    const aoPass = ao.current;
    return () => {
      cancel();
      window.clearTimeout(timer);
      setPipeline(null);
      useLookStore.setState({ fx: false });
      restore();
      release(c, aoPass);
    };
  }, [gl, scene, camera, onFail]);

  // 자식이 새로 만들어지면 패스를 다시 쌓으므로 한 번만 만듦
  const effects = useMemo(
    () => (
      <>
        <N8AO ref={ao as never} quality="medium" halfRes {...AO} />
        <Bloom mipmapBlur {...GLOW} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <BrightnessContrast brightness={GRADE.brightness} contrast={GRADE.contrast} />
        <HueSaturation saturation={GRADE.saturation} />
      </>
    ),
    [],
  );

  return (
    <EffectComposer ref={composer} enabled={false} multisampling={0}>
      {effects}
    </EffectComposer>
  );
}
