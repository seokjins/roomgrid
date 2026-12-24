import { useThree } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, ToneMapping } from '@react-three/postprocessing';
import { BloomEffect, Effect, EffectPass, ToneMappingMode, type EffectComposer as Composer, type MipmapBlurPass, type Pass } from 'postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import { ACESFilmicToneMapping, HalfFloatType, Material, Mesh, PlaneGeometry, Scene, Texture, Uniform, Vector2, WebGLRenderTarget, type ShaderMaterial } from 'three';
import { GRADE } from '../../lib/grade';
import { setPipeline, stillFor, useLookStore } from './look';
import { compileForEffects, whenReady } from './warm';

/** 이 시간이 지나도 셰이더가 준비되지 않으면 기다리지 않고 켬 (ms) */
const MAX_WAIT = 20_000;
/**
 * 셰이더가 준비된 뒤 켤 때까지: 그래픽 드라이버가 마무리할 시간을 주고(rest), 처음 켜는 순간의 짧은 멈춤이
 * 느껴지지 않게 화면이 잠깐 멈춰 있을 때(still) 켬. 계속 움직이고 있으면 limit 까지만 기다림 (ms)
 */
const START = { rest: 1200, still: 350, limit: 6000 };

/** 가장자리 다듬기(MSAA) 표본 수. 창틀·책상 다리·모니터 테두리의 계단을 없앰 */
const SAMPLES = 4;

/**
 * 천장·벽·가구 모서리의 접촉 음영 (단위 m). falloff 를 아주 짧게 잡아, 벽에서 떨어진 가구 뒤로
 * 검은 테두리가 번지지 않고 정말 맞닿은 자리만 묵직하게 가라앉는다.
 */
const AO = { aoRadius: 0.18, distanceFalloff: 0.085, intensity: 2.5, color: '#1d140d' } as const;
/** 창밖 하늘과 전구에만 맺히는 아주 옅은 빛 번짐. 햇빛이 든 흰 벽·바닥이 뿌옇게 뭉개지지 않게 문턱을 높임 */
const GLOW = { luminanceThreshold: 1.25, luminanceSmoothing: 0.2, intensity: 0.2, radius: 0.62 } as const;

/** 미리 그려 둔 그림으로 채광을 재생할 때는 빛 번짐을 이만큼(프레임) 걸러 한 번 고침. 넓게 번진 옅은 빛이라 차이가 보이지 않음 */
const GLOW_EVERY = 3;

/** 따로 계산해 둔 접촉 음영을 곱함. 카메라와 가구가 그대로인 동안에는 한 번 계산한 것을 계속 써서 지글거리지 않음 */
class ShadeEffect extends Effect {
  constructor(map: Texture) {
    super(
      'ShadeEffect',
      /* glsl */ `uniform sampler2D shadeMap;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(inputColor.rgb * texture2D(shadeMap, uv).rgb, inputColor.a);
      }`,
      { uniforms: new Map([['shadeMap', new Uniform(map)]]) },
    );
  }
}

/** N8AO 가 그림 대신 "곱할 음영"만 내놓게 함 */
interface ShadePass extends Pass {
  configuration: { renderMode: number; colorMultiply: boolean };
}

/** 객체가 품고 있는 재질을 모두 찾음 (패스 → 효과 → 안쪽 패스) */
function findMaterials(value: unknown, out: Set<Material>, seen = new Set<object>(), depth = 0) {
  if (!value || typeof value !== 'object' || seen.has(value) || depth > 6) return;
  seen.add(value);
  if (value instanceof Material) out.add(value);
  else if (value instanceof Mesh) findMaterials(value.material, out, seen, depth + 1);
  else if (value instanceof Scene || value instanceof Texture || value instanceof WebGLRenderTarget || ArrayBuffer.isView(value)) return;
  else for (const v of value instanceof Map || value instanceof Set ? value.values() : Object.values(value)) findMaterials(v, out, seen, depth + 1);
}

/** 후처리 패스가 쓰는 셰이더도 미리 컴파일 (처음 켜는 순간 화면이 멈추지 않게). 마지막 패스만 화면에 바로 그림 */
function compilePasses(passes: Pass[], compile: (scene: Scene, onScreen: boolean) => void) {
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
 * EffectComposer 는 효과와 버퍼를 만들어 주는 역할만 하고, 그리는 순서는 여기서 정한다.
 * 음영은 따로 계산해 두고 나머지 효과와 함께 한 패스로 합쳐, 화면을 여러 번 덮어 그리는 비용을 없앤다.
 * 톤매핑은 마지막에 한 번만 적용한다(후처리 버퍼에는 three 가 톤매핑을 넣지 않음). 노출은 시간대별 값을 그대로 쓴다.
 * 여기서는 준비만 하고, 화면은 InsideLoop·CaptureBridge 가 drawFrame 으로 그린다. 준비되기 전에는 기본 렌더러로 보인다.
 */
export default function PostEffects({ onFail }: { onFail: (error: unknown) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const composer = useRef<Composer>(null);
  const ao = useRef<ShadePass>(null);

  useEffect(() => {
    const c = composer.current;
    const shade = ao.current;
    if (!c || !shade) return;
    shade.configuration.renderMode = 1;
    shade.configuration.colorMultiply = false;
    const shadeMap = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    const effects = c.passes.flatMap((p) => (p instanceof EffectPass ? (p as unknown as { effects: Effect[] }).effects : []));
    const finish = new EffectPass(camera, new ShadeEffect(shadeMap.texture), ...effects);
    finish.initialize(gl, false, HalfFloatType);
    finish.renderToScreen = true;
    // 넓은 벽의 은은한 밝기 변화가 띠로 끊겨 보이지 않게
    finish.dithering = true;
    // 빛 번짐은 절반 해상도에서 시작 (어차피 넓게 번지는 빛이라 모양은 같고 비용만 줄어듦)
    const glow = effects.find((e) => e instanceof BloomEffect) as (BloomEffect & { mipmapBlurPass: MipmapBlurPass }) | undefined;
    let keepGlow = false;
    let turns = 0;
    if (glow) {
      const update = glow.update.bind(glow);
      glow.update = (...args) => void (keepGlow || update(...args));
      glow.mipmapBlurPass.levels = 7;
    }
    // EffectComposer 가 렌더러에서 끄는 자동 지우기·톤매핑을 되돌림: 기본 렌더러로 그리는 화면이 달라지지 않게
    // (후처리 버퍼에 그릴 때는 어차피 톤매핑이 들어가지 않음)
    const restore = () => {
      gl.autoClear = true;
      gl.toneMapping = ACESFilmicToneMapping;
    };
    const size = new Vector2();
    const last = { width: 0, height: 0 };
    /** 해상도가 바뀌었으면 후처리 버퍼도 같은 크기로 (캔버스 크기는 그대로 두고 버퍼만 맞춤). 바뀌었으면 true */
    const fit = () => {
      const { width, height } = gl.domElement;
      if (last.width === width && last.height === height) return false;
      gl.getSize(size);
      c.setSize(size.x, size.y, false);
      finish.setSize(width, height);
      glow?.luminancePass.setSize(width / 2, height / 2);
      glow?.mipmapBlurPass.setSize(width / 2, height / 2);
      Object.assign(last, { width, height });
      return true;
    };
    const start = () => {
      setPipeline({
        render: ({ smooth = true, keepShade = false }) => {
          gl.autoClear = true;
          // 방을 그리는 버퍼만 MSAA 로 (화면 전체를 덮는 후처리 패스에는 효과가 없음)
          const samples = smooth ? SAMPLES : 0;
          if (c.inputBuffer.samples !== samples) {
            c.inputBuffer.samples = samples;
            c.inputBuffer.dispose();
          }
          const resized = fit();
          turns = 0;
          gl.setRenderTarget(c.inputBuffer);
          gl.render(scene, camera);
          if (resized || !keepShade) {
            shadeMap.setSize(last.width, last.height);
            shade.render(gl, c.inputBuffer, shadeMap);
          }
          finish.render(gl, c.inputBuffer, null as never);
        },
        finish: (picture) => {
          gl.autoClear = true;
          // 접촉 음영은 카메라가 멈춘 뒤 그린 마지막 장의 것을 늘려 씀
          if (fit()) turns = 0;
          keepGlow = turns++ % GLOW_EVERY !== 0;
          finish.render(gl, picture, null as never);
          keepGlow = false;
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
      compilePasses([shade, finish], (s, onScreen) => (onScreen ? gl.compile(s, camera) : compileForEffects(gl, s, camera)));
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
    return () => {
      cancel();
      window.clearTimeout(timer);
      setPipeline(null);
      useLookStore.setState({ fx: false });
      restore();
      release(c, shade);
      shadeMap.dispose();
      finish.fullscreenMaterial.dispose();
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
    <EffectComposer ref={composer} enabled={false} multisampling={SAMPLES}>
      {effects}
    </EffectComposer>
  );
}
