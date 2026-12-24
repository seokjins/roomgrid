import {
  CustomBlending,
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  NearestFilter,
  NoToneMapping,
  OneFactor,
  RGBAFormat,
  RepeatWrapping,
  ClampToEdgeWrapping,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
  type ShaderMaterial,
  type Texture,
} from 'three';
import * as Library from 'three-gpu-pathtracer';
import type { MeshBVH } from 'three-mesh-bvh';
import { GRADE } from '../grade';
import { SKY_GLSL, setSky, skyUniforms } from '../sky';
import { Denoiser, halfTarget } from './denoise';
import { GUIDE_SHADER, RANDOM, TRACE_SHADER } from './kernel';
import { BVH_OPTIONS, packScene, type PackedScene } from './pack';
import { Screen, pass } from './screen';
import { SampleTexture } from './sequence';
import type { Snapshot } from './snapshot';

/**
 * 실사 렌더 엔진. 화면용 3D 와는 다른 WebGL 컨텍스트를 쓰므로 편집 화면에 영향을 주지 않는다.
 * 장면 병합·BVH·타일 누적은 three-gpu-pathtracer / three-mesh-bvh 가 맡고, 셰이더는 kernel.ts 의 실내 전용 셰이더로 바꿔 끼운다.
 */

/** 라이브러리의 타일 누적 렌더러 (형식 선언에는 빠져 있음) */
interface TileRenderer {
  samples: number;
  tiles: Vector2;
  alpha: boolean;
  target: WebGLRenderTarget;
  material: ShaderMaterial & { onBeforeRender: () => void };
  _compileFunction: () => void;
  _blendTargets: WebGLRenderTarget[];
  _fsQuad: { _mesh: Mesh };
  setCamera(camera: Snapshot['camera']): void;
  setSize(w: number, h: number): void;
  reset(): void;
  update(): void;
  dispose(): void;
}

interface SceneMaker {
  bvhOptions: object;
  attributes: string[];
  setObjects(objects: Object3D): void;
  generate(): { bvh: MeshBVH; geometry: BufferGeometry; materials: Material[] };
}

const { PathTracingRenderer, PathTracingSceneGenerator } = Library as unknown as {
  PathTracingRenderer: new (gl: WebGLRenderer) => TileRenderer;
  PathTracingSceneGenerator: new () => SceneMaker;
};

/** 빛이 되튀는 횟수의 상한 */
const DEPTH = 7;
/** 되튄 빛 한 줄기가 낼 수 있는 가장 밝은 값 (방 평균 밝기의 몇 배). 이보다 밝은 값은 흰 점으로만 보이므로 자름 */
const FIRE_LIMIT = 3.2;
/** 밝기 맞추기: 시험 그림의 화소·표본 수, 실시간 화면의 몇 배 밝기로, 광원 세기를 바꿀 수 있는 범위, 색감을 따라가는 정도와 한도 */
const TUNE = { pixels: 36000, samples: 24, brightness: 0.97, min: 0.5, max: 6, tint: 0.92, cast: 1.6, cells: [48, 27] } as const;
/** 해의 반지름 (탄젠트). 실제보다 넓게 잡아 창틀 그림자 끝이 부드러움 */
const SUN_SIZE = 0.016;
/** 창 아래쪽에서 올라오는 빛: 땅과 건물에 되튄 만큼 */
const GROUND = [0.56, 0.52, 0.46] as const;

/** 창밖 풍경 그림: 1도에 몇 화소 · 고도 범위 (도) */
const SKY = { density: 16, low: -52, high: 60 };

/** 길잡이(면의 색·법선)를 모으는 표본 수 */
const GUIDE_SAMPLES = 24;

/** 한 번에 GPU 에 맡기는 일의 길이 (ms): 길면 화면이 버벅이고, 아주 길면 드라이버가 끊음 */
const SLICE = { min: 22, aim: 34, max: 48 };

const DISPLAY = /* glsl */ `
uniform highp sampler2D picture;
uniform float exposure;
varying vec2 vUv;
vec3 fit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
vec3 aces(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c * exposure / 0.6);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * fit(c), 0.0, 1.0);
}
vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }
vec3 decode(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
/** 실시간 고화질과 같은 색보정 */
vec3 grade(vec3 c) {
  c = (encode(c) + ${(GRADE.brightness - 0.5).toFixed(4)}) / ${(1 - GRADE.contrast).toFixed(4)} + 0.5;
  c = decode(clamp(c, 0.0, 1.0));
  vec3 diff = (c.r + c.g + c.b) / 3.0 - c;
  return encode(clamp(c + diff * ${(1 - 1 / (1.001 - GRADE.saturation)).toFixed(5)}, 0.0, 1.0));
}`;

const SHOW = /* glsl */ `
${DISPLAY}
void main() {
  // 1/255 보다 작은 무작위 값을 더해 하늘·벽의 부드러운 변화가 띠로 끊겨 보이지 않게
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(grade(aces(texture2D(picture, vUv).rgb)) + dither / 255.0, 1.0);
}`;

const PANORAMA = /* glsl */ `
${SKY_GLSL}
uniform vec2 front;
uniform vec3 range;
varying vec2 vUv;
void main() {
  float az = (vUv.x - 0.5) / range.x;
  float el = vUv.y / range.y + range.z;
  vec2 flat2 = front * cos(az) + vec2(-front.y, front.x) * sin(az);
  gl_FragColor = vec4(skyColor(vec3(flat2.x * cos(el), sin(el), flat2.y * cos(el)), front), 1.0);
}`;

/** 화면이 보이지 않을 때 타이머는 1초에 한 번으로 느려지므로, 그때는 메시지로 차례를 넘김 */
const channel = typeof MessageChannel === 'undefined' ? null : new MessageChannel();
const turn = () =>
  new Promise<void>((done) => {
    if (channel && document.hidden) {
      channel.port1.onmessage = () => done();
      channel.port2.postMessage(0);
    } else window.setTimeout(done, 1);
  });

/** 칸마다 평균 낸 작은 그림 (RGB). 아래에서 위로 읽힌 화소도 평균을 견주는 데는 상관없음 */
function shrink(data: Float32Array, width: number, height: number) {
  const [w, h] = TUNE.cells;
  const out = new Float32Array(w * h * 3);
  const count = new Float32Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = Math.floor((y / height) * h) * w + Math.floor((x / width) * w);
      count[cell]++;
      for (let k = 0; k < 3; k++) out[cell * 3 + k] += data[(y * width + x) * 4 + k];
    }
  }
  return out.map((v, i) => v / count[Math.floor(i / 3)]);
}

function shrinkImage(image: CanvasImageSource) {
  const [w, h] = TUNE.cells;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** 화면에 보일 색 (DISPLAY 의 aces 와 같은 식, 0~1) */
function shown([r, g, b]: number[], exposure: number, out: Float32Array) {
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const e = exposure / 0.6;
  const x = fit((0.59719 * r + 0.35458 * g + 0.04823 * b) * e);
  const y = fit((0.076 * r + 0.90834 * g + 0.01566 * b) * e);
  const z = fit((0.0284 * r + 0.13383 * g + 0.83777 * b) * e);
  const encode = (v: number) => (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
  out[0] = encode(1.60475 * x - 0.53108 * y - 0.07367 * z);
  out[1] = encode(-0.10208 * x + 1.10813 * y - 0.00605 * z);
  out[2] = encode(-0.00327 * x - 0.07276 * y + 1.07602 * z);
}

export class RoomTracer {
  readonly canvas = document.createElement('canvas');
  readonly gl: WebGLRenderer;
  private screen: Screen;
  private tiles: TileRenderer;
  private sequence = new SampleTexture();
  private denoiser = new Denoiser();
  private packed: PackedScene | null = null;
  private sky: WebGLRenderTarget | null = null;
  private guides: WebGLRenderTarget | null = null;
  private guideMaterial: ShaderMaterial | null = null;
  /** 분산을 어림하려고 도중에 떠 둔 그림 두 장 */
  private saved = [
    { target: halfTarget(), samples: 0 },
    { target: halfTarget(), samples: 0 },
  ];
  private show = pass(SHOW, { picture: { value: null }, exposure: { value: 1 } });
  private copy = pass('uniform highp sampler2D picture; void main() { gl_FragColor = texelFetch(picture, ivec2(gl_FragCoord.xy), 0); }', { picture: { value: null } });
  private fences: WebGLSync[] = [];
  private lost = false;
  private disposed = false;
  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  /** 그림의 밝기 (톤매핑 노출) */
  exposure = 1;
  /** GPU 가 1초에 계산하는 화소·표본 수 (잰 뒤에 채워짐) */
  speed = 0;

  constructor() {
    this.canvas.addEventListener('webglcontextlost', this.onLost);
    try {
      this.gl = new WebGLRenderer({ canvas: this.canvas, alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    } catch {
      throw new Error('이 브라우저에서 그래픽 가속(WebGL2)을 하나 더 켜지 못했습니다.');
    }
    this.gl.toneMapping = NoToneMapping;
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.debug.checkShaderErrors = false;
    if (!this.gl.extensions.has('EXT_color_buffer_float')) {
      this.gl.dispose();
      this.gl.forceContextLoss();
      throw new Error('이 기기는 실사 렌더에 필요한 그래픽 기능(부동소수점 버퍼)을 지원하지 않습니다.');
    }
    this.gl.extensions.has('OES_texture_float_linear');
    this.screen = new Screen(this.gl);
    this.tiles = new PathTracingRenderer(this.gl);
    // 부동소수점 버퍼에 섞어 그리지 못하는 기기에서는 두 장을 번갈아 누적
    if (!this.gl.extensions.has('EXT_float_blend')) this.tiles.alpha = true;
  }

  private alive() {
    if (this.disposed) throw new DOMException('닫힘', 'AbortError');
    if (this.lost || this.gl.getContext().isContextLost()) throw new Error('그래픽 장치 연결이 끊겼습니다.');
  }

  /** 장면을 GPU 로 옮김 */
  load(shot: Snapshot) {
    const maker = new PathTracingSceneGenerator();
    maker.attributes = ['position', 'normal', 'uv', 'color'];
    maker.bvhOptions = BVH_OPTIONS;
    maker.setObjects(shot.scene);
    const { bvh, geometry, materials } = maker.generate();
    const list = [...shot.surfaces.keys()];
    this.packed = packScene(this.gl, { geometry, bvh, surfaces: [...shot.surfaces.values()], surfaceOf: materials.map((m) => list.indexOf(m)), lamps: shot.lamps });
    geometry.dispose();
    shot.scene.clear();

    this.sky = this.paintSky(shot.sky);
    this.exposure = shot.exposure;

    const { material } = this.tiles;
    // 라이브러리가 자기 셰이더를 스스로 고치고 컴파일하지 않게
    material.removeEventListener('recompilation' as never, this.tiles._compileFunction as never);
    material.onBeforeRender = () => {};
    const library = material.uniforms;
    const range = this.skyRange(shot.sky.around);
    const uniforms = {
      // 라이브러리의 렌더러가 표본마다 고쳐 쓰는 값(카메라·투명도·해상도)은 같은 것을 함께 씀
      resolution: library.resolution,
      opacity: library.opacity,
      cameraWorldMatrix: library.cameraWorldMatrix,
      invProjectionMatrix: library.invProjectionMatrix,
      stratifiedTexture: { value: this.sequence },
      ...this.packed.uniforms,
      groundTint: { value: new Vector3(...GROUND) },
      sunDir: { value: shot.sun.direction },
      sunColor: { value: shot.sun.color },
      sunSize: { value: SUN_SIZE },
      lampGain: { value: new Vector3(1, 1, 1) },
      skyMap: { value: this.sky.texture },
      skyFront: { value: shot.sky.front },
      skyScale: { value: range },
      pixelAngle: { value: 0.001 },
      maxDepth: { value: DEPTH },
      maxSteps: { value: RANDOM.steps - 1 },
      fireLimit: { value: FIRE_LIMIT },
    };
    material.uniforms = { ...library, ...uniforms };
    material.fragmentShader = TRACE_SHADER;
    this.guideMaterial = pass(GUIDE_SHADER, { ...uniforms, resolution: { value: new Vector2() }, opacity: { value: 1 / GUIDE_SAMPLES } }, true);
    Object.assign(this.guideMaterial, { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, transparent: true });
    this.tiles.setCamera(shot.camera);
  }

  /** 가로·세로 1라디안이 그림의 얼마인지, 가장 낮은 고도 */
  private skyRange(around: boolean) {
    const rad = Math.PI / 180;
    return new Vector3(1 / ((around ? 360 : 200) * rad), 1 / ((SKY.high - SKY.low) * rad), SKY.low * rad);
  }

  private paintSky({ front, around, hour, facing }: Snapshot['sky']) {
    const max = Math.min(8192, this.gl.capabilities.maxTextureSize);
    const span = around ? 360 : 200;
    const density = Math.min(SKY.density, max / span);
    const target = new WebGLRenderTarget(Math.round(span * density), Math.round((SKY.high - SKY.low) * density), {
      format: RGBAFormat,
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: around ? RepeatWrapping : ClampToEdgeWrapping,
      depthBuffer: false,
    });
    const uniforms = { ...skyUniforms(), front: { value: front }, range: { value: this.skyRange(around) } };
    setSky(uniforms, hour, facing);
    const material = pass(PANORAMA, uniforms);
    this.screen.draw(material, target);
    material.dispose();
    return target;
  }

  /** 셰이더 준비. 드라이버가 번역하지 못한 셰이더로 그리면 GPU 프로세스가 통째로 끊기므로 미리 확인 */
  async compile() {
    this.alive();
    const { material } = this.tiles;
    await this.screen.compile([material, this.guideMaterial!, ...this.denoiser.materials, this.show, this.copy], () => this.alive());
    this.alive();
    const raw = this.gl.getContext();
    for (const m of [material, this.guideMaterial!]) {
      const { program } = (this.gl.properties.get(m) as { currentProgram: { program: WebGLProgram } }).currentProgram;
      const log = raw.getProgramInfoLog(program) ?? '';
      if (!raw.getProgramParameter(program, raw.LINK_STATUS) || /\berror X\d+/.test(log)) throw new Error(`셰이더를 준비하지 못했습니다. ${log.slice(0, 200)}`);
    }
  }

  get samples() {
    return Math.floor(this.tiles.samples + 1e-6);
  }

  /** 지금까지의 표본을 평균 낸 그림. 두 장을 번갈아 쓰는 기기에서는 방금 쓴 쪽 */
  private get picture(): Texture {
    const { alpha, target, _blendTargets } = this.tiles;
    return (alpha ? _blendTargets[this.samples & 1] : target).texture;
  }

  get size() {
    return { width: this.tiles.target.width, height: this.tiles.target.height };
  }

  /** 그림 크기를 정하고 처음부터 다시 누적 */
  resize(width: number, height: number, fov: number) {
    this.tiles.setSize(width, height);
    this.tiles.reset();
    this.sequence.reset();
    this.saved.forEach((s) => (s.samples = 0));
    this.guides?.dispose();
    this.guides = null;
    this.gl.setSize(width, height, false);
    this.tiles.material.uniforms.pixelAngle.value = (2 * Math.tan((fov * Math.PI) / 360)) / height;
  }

  /**
   * GPU 가 맡은 일이 ahead 개만 남을 때까지 기다림 (그동안 화면은 멈추지 않음).
   * 하나를 미리 맡겨 두면 GPU 가 다음 일을 기다리며 노는 시간이 없다
   */
  private async settle(ahead = 0) {
    const gl = this.gl.getContext() as WebGL2RenderingContext;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (fence) this.fences.push(fence);
    while (this.fences.length > ahead) {
      this.alive();
      if (gl.getSyncParameter(this.fences[0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(this.fences.shift()!);
      else await turn();
    }
  }

  /** 지금까지의 그림을 떠 둠 (표본 수가 두 배가 될 때마다 번갈아) */
  private keep() {
    const n = this.samples;
    if (n < 1 || (n & (n - 1)) !== 0) return;
    const [older] = [...this.saved].sort((a, b) => a.samples - b.samples);
    const { width, height } = this.size;
    older.target.setSize(width, height);
    older.samples = n;
    this.copy.uniforms.picture.value = this.picture;
    this.screen.draw(this.copy, older.target);
  }

  /** 표본이 count 장 모일 때까지 누적. keepGoing 이 false 를 돌려주면 그 표본까지만 */
  async accumulate(count: number, keepGoing: () => boolean) {
    const { width, height } = this.size;
    const area = width * height;
    // 처음에는 아주 잘게 나눠 보고, 걸린 시간에 맞춰 키움
    let slices = Math.max(1, Math.round(this.speed ? ((area / this.speed) * 1000) / SLICE.max : area / 16000));
    let started = performance.now();
    while (this.samples < count && keepGoing()) {
      this.tiles.tiles.set(1, Math.min(slices, height));
      const parts = this.tiles.tiles.y;
      for (let i = 0; i < parts; i++) {
        this.tiles.update();
        await this.settle(1);
      }
      const now = performance.now();
      const spent = now - started;
      started = now;
      const each = spent / parts;
      const speed = (area / spent) * 1000;
      this.speed = this.speed ? this.speed * 0.7 + speed * 0.3 : speed;
      if (each > SLICE.max) slices = Math.ceil(slices * Math.min(4, each / SLICE.aim));
      else if (each < SLICE.min) slices = Math.max(1, Math.floor(slices * Math.max(0.25, each / SLICE.aim)));
      this.keep();
    }
    await this.settle();
  }

  /** 지금 크기로 count 장을 더 그리며 속도를 다시 잼 */
  async measure(count: number) {
    const { width, height } = this.size;
    const from = performance.now();
    await this.accumulate(this.samples + count, () => true);
    this.speed = (width * height * count * 1000) / (performance.now() - from);
  }

  /** 면의 색·법선·위치를 모음 */
  async trackGuides() {
    if (this.guides || !this.guideMaterial) return;
    const { width, height } = this.size;
    const target = new WebGLRenderTarget(width, height, { count: 4, format: RGBAFormat, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    // 위치는 몇 mm 차이로 같은 면인지 가리므로 되도록 32비트로
    if (this.gl.extensions.has('EXT_float_blend')) target.textures[2].type = FloatType;
    this.gl.setRenderTarget(target);
    this.gl.clear();
    this.gl.setRenderTarget(null);
    this.guideMaterial.uniforms.resolution.value.set(width, height);
    const sequence = this.guideMaterial.uniforms.stratifiedTexture.value as SampleTexture;
    const at = sequence.mark();
    sequence.reset();
    const auto = this.gl.autoClear;
    this.gl.autoClear = false;
    for (let i = 0; i < GUIDE_SAMPLES; i++) {
      sequence.next();
      this.screen.draw(this.guideMaterial, target);
      if (i % 2) await this.settle();
    }
    this.gl.autoClear = auto;
    sequence.mark(at);
    this.guides = target;
  }

  /** 캔버스에 그림. clean 이면 노이즈를 지워서 */
  present(clean: boolean) {
    this.alive();
    this.show.uniforms.picture.value = clean ? this.cleaned() : this.picture;
    this.show.uniforms.exposure.value = this.exposure;
    this.screen.draw(this.show, null);
  }

  private cleaned(): Texture {
    const { samples } = this;
    const earlier = [...this.saved].filter((s) => s.samples > 0 && s.samples <= samples * 0.8).sort((a, b) => b.samples - a.samples)[0];
    if (!earlier || !this.guides) return this.picture;
    const [base, normal, place, sky] = this.guides.textures;
    return this.denoiser.run(this.screen, { picture: this.picture, samples, earlier: earlier.target.texture, earlierSamples: earlier.samples, guides: { base, normal, place, sky }, ...this.size });
  }

  /** 그림을 CPU 로 읽어 옴 */
  private read(texture: Texture) {
    const { width, height } = this.size;
    const target = new WebGLRenderTarget(width, height, { format: RGBAFormat, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    this.copy.uniforms.picture.value = texture;
    this.screen.draw(this.copy, target);
    const data = new Float32Array(width * height * 4);
    this.gl.readRenderTargetPixels(target, 0, 0, width, height, data);
    target.dispose();
    return data;
  }

  /**
   * 작은 그림을 먼저 그려 이 기기의 속도를 재고, 실시간 화면(before)과 전체 밝기·색감이 비슷해지도록 광원의 세기를 맞춤.
   * 실시간 화면은 간접광을 어림한 값으로 더하므로 같은 광원이라도 진짜로 계산하면 밝기가 달라진다.
   * 창밖 풍경과 화면 속 불빛은 그대로 두고 방을 비추는 빛만 바꾸므로 하늘이 하얗게 날아가지 않음
   */
  async tune(before: CanvasImageSource, aspect: number, fov: number) {
    const width = Math.round(Math.sqrt(TUNE.pixels * aspect));
    const height = Math.round(width / aspect);
    const gain = this.tiles.material.uniforms.lampGain.value as Vector3;
    gain.set(1, 1, 1);
    this.resize(width, height, fov);
    await this.accumulate(TUNE.samples, () => true);
    await this.trackGuides();
    this.alive();
    const lit = shrink(this.read(this.picture), width, height);
    const sky = shrink(this.read(this.guides!.textures[3]), width, height);
    const goal = shrinkImage(before);
    if (!goal) return;
    const look = new Float32Array(3);
    const want = [0, 0, 0];
    for (let i = 0; i < goal.length; i += 4) for (let k = 0; k < 3; k++) want[k] += goal[i + k] / 255 / (goal.length / 4);
    const g = [1, 1, 1];
    for (let round = 0; round < 24; round++) {
      const mean = [0, 0, 0];
      for (let i = 0; i < lit.length; i += 3) {
        shown([0, 1, 2].map((k) => sky[i + k] + Math.max(0, lit[i + k] - sky[i + k]) * g[k]), this.exposure, look);
        for (let k = 0; k < 3; k++) mean[k] += look[k] / (lit.length / 3);
      }
      for (let k = 0; k < 3; k++) g[k] = Math.min(12, Math.max(0.1, g[k] * Math.pow((want[k] * TUNE.brightness) / Math.max(1e-3, mean[k]), 1.6)));
    }
    const all = Math.cbrt(g[0] * g[1] * g[2]);
    const level = Math.min(TUNE.max, Math.max(TUNE.min, all));
    gain.set(...(g.map((v) => level * Math.min(TUNE.cast, Math.max(1 / TUNE.cast, (v / all) ** TUNE.tint))) as [number, number, number]));
    // 되튄 빛의 상한도 방의 밝기를 따라감: 어두운 밤에는 작은 값도 흰 점으로 보임
    let mean = 0;
    for (let i = 0; i < lit.length; i++) mean += Math.max(0, lit[i] - sky[i]) / lit.length;
    this.tiles.material.uniforms.fireLimit.value = Math.min(12, Math.max(0.05, mean * level * FIRE_LIMIT));
  }

  /** GPU 메모리를 모두 돌려주고 컨텍스트까지 닫음 */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.packed?.dispose();
    this.sky?.dispose();
    this.guides?.dispose();
    this.saved.forEach((s) => s.target.dispose());
    [this.show, this.copy, this.guideMaterial, this.tiles.material].forEach((m) => m?.dispose());
    this.sequence.dispose();
    this.denoiser.dispose();
    for (const u of Object.values(this.tiles.material.uniforms)) {
      const v = u.value as { isTexture?: boolean; dispose?: () => void } | null;
      if (v?.isTexture) v.dispose?.();
    }
    this.tiles.dispose();
    this.screen.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
