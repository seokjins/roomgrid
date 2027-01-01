import { useThree } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, ToneMapping } from '@react-three/postprocessing';
import { BloomEffect, Effect, EffectAttribute, EffectPass, ToneMappingMode, type EffectComposer as Composer, type MipmapBlurPass, type Pass } from 'postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import { ACESFilmicToneMapping, HalfFloatType, Material, Mesh, PlaneGeometry, Scene, Texture, Uniform, Vector2, WebGLRenderTarget, type ShaderMaterial } from 'three';
import { isMobileGPU } from '../../lib/gpuProfile';
import { GRADE } from '../../lib/grade';
import { broken, darkness, gpuCaps, suspicious } from './gpuCaps';
import { setPipeline, stillFor, useLookStore } from './look';
import { compileForEffects, whenReady } from './warm';

/** 이 시간이 지나도 셰이더가 준비되지 않으면 기다리지 않고 켬 (ms) */
const MAX_WAIT = 20_000;
/**
 * 셰이더가 준비된 뒤 켤 때까지: 그래픽 드라이버가 마무리할 시간을 주고(rest. 후처리를 warm 전부터 미리 만들어 뒀으면 brief), 처음 켜는 순간의 짧은 멈춤이
 * 느껴지지 않게 화면이 잠깐 멈춰 있을 때(still) 켬. 계속 움직이고 있으면 limit 까지만 기다림 (ms)
 */
const START = { rest: 1200, brief: 300, warm: 3000, still: 350, limit: 6000 };

/** 이만큼 움직임이 없었으면 멈춘 화면으로 봄 (ms) */
const STOPPED = 100;

/** 가장자리 다듬기(MSAA) 표본 수. 창틀·책상 다리·모니터 테두리의 계단을 없앰. 모바일 GPU 는 실수 버퍼의 MSAA 가 불안정해 마지막 패스에서 대신함 (SmoothEffect) */
const SAMPLES = isMobileGPU() ? 0 : 4;

/**
 * 천장·벽·가구 모서리의 접촉 음영 (단위 m). falloff 를 아주 짧게 잡아, 벽에서 떨어진 가구 뒤로
 * 검은 테두리가 번지지 않고 정말 맞닿은 자리만 묵직하게 가라앉는다.
 */
const AO = { aoRadius: 0.18, distanceFalloff: 0.085, intensity: 2.5, color: '#1d140d' } as const;
/** 창밖 하늘과 전구에만 맺히는 아주 옅은 빛 번짐. 햇빛이 든 흰 벽·바닥이 뿌옇게 뭉개지지 않게 문턱을 높임 */
const GLOW = { luminanceThreshold: 1.25, luminanceSmoothing: 0.2, intensity: 0.2, radius: 0.62 } as const;

/** 방 그림에서 받아들이는 가장 밝은 값. 전구와 하늘도 5 안팎 */
const BRIGHTEST = 16;

/**
 * 숫자가 아닌 값(NaN)·무한대·터무니없이 큰 값은 1(눈에 띄지 않는 흰 점)로, 음수는 0 으로 바꿈.
 * 그런 점이 하나만 섞여도 빛 번짐이 화면 전체로 퍼뜨려 실내뷰가 통째로 하얘진다 (PC 그래픽 장치).
 * 비교식(c > 0.0)은 그래픽 장치가 계산을 줄이면서 NaN 을 참으로 넘기기도 해, 비트를 직접 봄
 */
const CLEAN = /* glsl */ `vec3 cleanColor(const in highp vec3 c) {
        bvec3 good = lessThan(floatBitsToUint(c) & 0x7fffffffu, floatBitsToUint(vec3(1000.0)));
        return clamp(vec3(good.r ? c.r : 1.0, good.g ? c.g : 1.0, good.b ? c.b : 1.0), 0.0, ${BRIGHTEST.toFixed(1)});
      }
      `;

/** 미리 그려 둔 그림으로 채광을 재생할 때는 빛 번짐을 이만큼(프레임) 걸러 한 번 고침. 넓게 번진 옅은 빛이라 차이가 보이지 않음 */
const GLOW_EVERY = 3;

/** 따로 계산해 둔 접촉 음영을 곱함. 카메라와 가구가 그대로인 동안에는 한 번 계산한 것을 계속 써서 지글거리지 않음 */
class ShadeEffect extends Effect {
  constructor(map: Texture) {
    super(
      'ShadeEffect',
      /* glsl */ `uniform sampler2D shadeMap;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        highp vec3 shade = texture2D(shadeMap, uv).rgb;
        // 숫자가 아닌 값은 그늘이 없는 것으로
        bvec3 good = lessThan(floatBitsToUint(shade) & 0x7fffffffu, uvec3(0x7f800000u));
        outputColor = vec4(inputColor.rgb * vec3(good.r ? shade.r : 1.0, good.g ? shade.g : 1.0, good.b ? shade.b : 1.0), inputColor.a);
      }`,
      { uniforms: new Map([['shadeMap', new Uniform(map)]]) },
    );
  }
}

/**
 * MSAA 없이 가장자리의 계단을 다듬음 (FXAA). 톤매핑 전의 아주 밝은 값이 섞여 있어, 1 아래로 눌러 섞은 뒤 되돌린다.
 * postprocessing 의 FXAA 는 1 을 넘는 밝은 값을 고려하지 않아 쓰지 않음
 */
class SmoothEffect extends Effect {
  constructor() {
    super(
      'SmoothEffect',
      /* glsl */ `vec3 pressed(const in vec2 at) {
        vec3 c = cleanColor(texture2D(inputBuffer, at).rgb);
        return c / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)));
      }
      float edge(const in vec3 c) { return sqrt(dot(c, vec3(0.2126, 0.7152, 0.0722))); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 center = pressed(uv);
        float m = edge(center);
        float nw = edge(pressed(uv + vec2(-1.0, 1.0) * texelSize));
        float ne = edge(pressed(uv + texelSize));
        float sw = edge(pressed(uv - texelSize));
        float se = edge(pressed(uv + vec2(1.0, -1.0) * texelSize));
        float low = min(m, min(min(nw, ne), min(sw, se)));
        float high = max(m, max(max(nw, ne), max(sw, se)));
        outputColor = inputColor;
        if (high - low < max(0.03, high * 0.1)) return;
        vec2 dir = vec2((sw + se) - (nw + ne), (ne + se) - (nw + sw));
        float soft = max((nw + ne + sw + se) * 0.03125, 0.0078125);
        dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + soft), -8.0, 8.0) * texelSize;
        vec3 a = 0.5 * (pressed(uv - dir / 6.0) + pressed(uv + dir / 6.0));
        vec3 b = 0.5 * a + 0.25 * (pressed(uv - dir * 0.5) + pressed(uv + dir * 0.5));
        float l = edge(b);
        vec3 c = l < low || l > high ? a : b;
        outputColor.rgb = c / max(1.0 - dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
      }`,
      // 원본 화면을 직접 읽으므로 톤매핑보다 먼저 실행되어야 함. EffectPass 는 attributes 가 큰 것부터 실행하는데
      // ToneMapping 이 CONVOLUTION 이라(한 패스에 하나만 허용) 그보다 큰, 순서만 정하는 값을 씀
      { attributes: (EffectAttribute.CONVOLUTION << 1) as EffectAttribute },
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

/** 셰이더가 방 그림을 읽는 자리(vec4 name = …)에서 잘못된 점을 걸러 냄 */
function dropBadPixels(material: Material | undefined, name: string) {
  const m = material as ShaderMaterial | undefined;
  const read = new RegExp(`vec4 ${name}\\s*=\\s*texture2D\\(inputBuffer,\\s*\\w+\\);`);
  const clean = `${name}.rgb = cleanColor(${name}.rgb);`;
  if (!m || !read.test(m.fragmentShader) || m.fragmentShader.includes(clean)) return;
  m.fragmentShader = m.fragmentShader.replace(read, `$& ${clean}`).replace('varying vec2 vUv;', `$&\n${CLEAN}`);
  m.needsUpdate = true;
}

/** 쉴 때 후처리용 버퍼의 그래픽 메모리를 바로 돌려줌 (다시 켜면 three 가 새로 만듦) */
function releaseBuffers(composer: Composer, ao: object | null) {
  composer.inputBuffer.dispose();
  composer.outputBuffer.dispose();
  if (ao) for (const v of Object.values(ao)) if (v instanceof WebGLRenderTarget || v instanceof Texture) v.dispose();
}

/** 없앨 때는 재질까지 */
function release(composer: Composer, ao: object | null) {
  releaseBuffers(composer, ao);
  if (!ao) return;
  const materials = new Set<Material>();
  findMaterials(ao, materials);
  materials.forEach((m) => m.dispose());
}

/**
 * 고화질 실내뷰의 후처리: 접촉 음영(N8AO) → 은은한 블룸 → ACES 톤매핑 → 미세 색보정.
 * EffectComposer 는 효과와 버퍼를 만들어 주는 역할만 하고, 그리는 순서는 여기서 정한다.
 * 음영은 따로 계산해 두고 나머지 효과와 함께 한 패스로 합쳐, 화면을 여러 번 덮어 그리는 비용을 없앤다.
 * 톤매핑은 마지막에 한 번만 적용한다(후처리 버퍼에는 three 가 톤매핑을 넣지 않음). 노출은 시간대별 값을 그대로 쓴다.
 * 접촉 음영은 그것이 쓰는 버퍼를 지원하는 PC 에서만 켠다 (gpuCaps). 없으면 나머지 효과만 입힌다.
 * 여기서는 준비만 하고, 화면은 InsideLoop·CaptureBridge 가 drawFrame 으로 그린다. 준비되기 전에는 기본 렌더러로 보인다.
 */
export default function PostEffects({ active, onFail }: { active: boolean; onFail: (error: unknown) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const composer = useRef<Composer>(null);
  const ao = useRef<ShadePass>(null);
  const shaded = gpuCaps(gl).shade;
  /** 준비해 둔 후처리를 켜고, 끄는 함수를 돌려줌 */
  const turnOn = useRef<() => () => void>();

  useEffect(() => {
    const c = composer.current;
    const shade = ao.current;
    if (!c || (shaded && !shade)) return;
    if (shade) {
      shade.configuration.renderMode = 1;
      shade.configuration.colorMultiply = false;
    }
    const shadeMap = shade && new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    const effects = c.passes.flatMap((p) => (p instanceof EffectPass ? (p as unknown as { effects: Effect[] }).effects : []));
    const finish = new EffectPass(camera, ...(SAMPLES === 0 ? [new SmoothEffect()] : []), ...(shadeMap ? [new ShadeEffect(shadeMap.texture)] : []), ...effects);
    finish.initialize(gl, false, HalfFloatType);
    finish.renderToScreen = true;
    // 넓은 벽의 은은한 밝기 변화가 띠로 끊겨 보이지 않게
    finish.dithering = true;
    dropBadPixels(finish.fullscreenMaterial, 'color0');
    // 빛 번짐은 절반 해상도에서 시작 (어차피 넓게 번지는 빛이라 모양은 같고 비용만 줄어듦)
    const glow = effects.find((e) => e instanceof BloomEffect) as (BloomEffect & { mipmapBlurPass: MipmapBlurPass }) | undefined;
    let keepGlow = false;
    let turns = 0;
    if (glow) {
      const update = glow.update.bind(glow);
      glow.update = (...args) => void (keepGlow || update(...args));
      glow.mipmapBlurPass.levels = 7;
      dropBadPixels(glow.luminancePass.fullscreenMaterial, 'texel');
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
    /** 다듬어 그리는 장마다 확인할지. PC 는 처음 켤 때와, 움직이다 멈춰 선명하게 그린 장만 */
    const always = isMobileGPU();
    let checked = false;
    /** 후처리한 그림이 거의 검거나 하얀데 후처리 없이 그리면 그렇지 않다면 이 기기에서는 고장 → 오류로 알려 후처리를 끔 (화면에는 방금 그린 기본 그림이 남음) */
    const check = () => {
      checked = true;
      const seen = darkness(gl.domElement);
      if (!suspicious(seen)) return;
      gl.setRenderTarget(null);
      gl.render(scene, camera);
      if (broken(seen, darkness(gl.domElement))) throw new Error('후처리 화면이 검거나 하얗게 나옴');
      finish.render(gl, c.inputBuffer, null as never);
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
          if (shade && shadeMap && (resized || !keepShade)) {
            shadeMap.setSize(last.width, last.height);
            shade.render(gl, c.inputBuffer, shadeMap);
          }
          finish.render(gl, c.inputBuffer, null as never);
          if (!checked || (smooth && !keepShade && (always || stillFor() > STOPPED))) check();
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
      useLookStore.setState({ fx: true, ao: shade !== null });
    };
    restore();
    try {
      keepInside(shade);
      compilePasses(shade ? [shade, finish] : [finish], (s, onScreen) => (onScreen ? gl.compile(s, camera) : compileForEffects(gl, s, camera)));
    } catch (e) {
      onFail(e);
    }
    const made = performance.now();
    turnOn.current = () => {
      let timer = 0;
      let cancel = () => {};
      // 미리 준비해 둔 셰이더뿐이면 드라이버를 기다릴 것 없이 바로 켬
      const fresh = (gl.info.programs ?? []).some((p) => !(p as unknown as { isReady: () => boolean }).isReady());
      const known = gl.info.programs?.length;
      try {
        compileForEffects(gl, scene, camera);
      } catch (e) {
        onFail(e);
      }
      const rest = performance.now() - made < START.warm ? START.rest : fresh || gl.info.programs?.length !== known ? START.brief : 0;
      cancel = whenReady(gl, MAX_WAIT, () => {
        const ready = performance.now();
        timer = window.setTimeout(function wait() {
          const waited = performance.now() - ready;
          // 사진·4컷 시트를 찍으려고 기다리는 중이면 바로 켬
          const now = useLookStore.getState().shot !== null || (waited >= rest && stillFor() > START.still) || waited > START.limit;
          if (now) start();
          else timer = window.setTimeout(wait, 60);
        }, 0);
      });
      return () => {
        cancel();
        window.clearTimeout(timer);
        setPipeline(null);
        useLookStore.setState({ fx: false, ao: false });
        restore();
        releaseBuffers(c, shade);
        shadeMap?.dispose();
      };
    };
    return () => {
      turnOn.current = undefined;
      restore();
      release(c, shade);
      shadeMap?.dispose();
      finish.fullscreenMaterial.dispose();
    };
  }, [gl, scene, camera, onFail, shaded]);

  useEffect(() => (active ? turnOn.current?.() : undefined), [active, gl, scene, camera, onFail, shaded]);

  // 자식이 새로 만들어지면 패스를 다시 쌓으므로 한 번만 만듦
  const effects = useMemo(
    () => (
      <>
        {shaded ? <N8AO ref={ao as never} quality="medium" halfRes {...AO} /> : <></>}
        <Bloom mipmapBlur {...GLOW} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <BrightnessContrast brightness={GRADE.brightness} contrast={GRADE.contrast} />
        <HueSaturation saturation={GRADE.saturation} />
      </>
    ),
    [shaded],
  );

  return (
    <EffectComposer ref={composer} enabled={false} multisampling={SAMPLES}>
      {effects}
    </EffectComposer>
  );
}
