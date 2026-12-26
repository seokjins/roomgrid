import {
  DepthTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Camera,
  type DirectionalLight,
  type IUniform,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { isMobileGPU } from '../../lib/gpuProfile';
import { MAX_HOUR } from '../../lib/sun';
import { DECOR_LAYER } from './parts';
import { keepShadowMap, requestShadowUpdate } from './shadowUpdate';
import { SUN_SHADOW_GLSL } from './sunShadowGlsl';
import { compileForEffects, shadersReady } from './warm';

/**
 * 카메라가 멈춘 채 채광만 흐를 때 한 장을 만드는 방법 (내장 그래픽·휴대폰용).
 *
 * 화면이 멈춰 있으면 시간에 따라 빠르게 바뀌는 것은 햇빛이 "어디에 닿는가"뿐이고, 빛의 세기와 색은 천천히 바뀐다. 그래서
 *   한 장 = 해 없는 방 + 햇빛 몫 × 햇빛이 닿는 정도
 * 로 나눈다. 앞의 두 그림은 조금 앞선 시각의 것을 조각조각 미리 그려 두었다가 두 시각 사이를 이어 섞고,
 * 햇빛이 닿는 정도(창살·가구 그림자)는 그 순간의 그림자 맵으로 매 프레임 정확히 다시 계산한다.
 * 방 전체를 매번 다시 그리지 않으므로, 해상도와 가장자리 다듬기를 멈춘 화면 그대로 두고도 부드럽게 흐른다.
 */

/** 미리 그려 두는 시각의 간격 (시간). 빛이 천천히 바뀌는 한낮과 깊은 밤에는 더 띄엄띄엄 */
const LATE = 20.5;
const spanAt = (h: number) => (h >= LATE ? 1.2 : h > 9 && h < 14.6 ? 0.9 : 0.6);
/** 빛이 바뀌는 빠르기가 꺾이는 시각 (해 질 무렵, 조명이 켜지는 동안). 이 시각에는 꼭 한 장을 그려 둠 */
const TURNS = [17.3, 18.2, 18.6, 19, 19.3, 19.6, LATE];
/** h 다음으로 그려 둘 시각. 꺾이는 시각이 가까우면 거기까지를 한 번이나 반씩 두 번에 (간격이 너무 짧으면 다음 장을 그릴 시간이 모자람) */
const nextHour = (h: number) => {
  const span = spanAt(h);
  const left = (TURNS.find((t) => t > h + 0.1) ?? MAX_HOUR) - h;
  return Math.min(h + (left < span + 0.1 ? left : left < span * 2 ? left / 2 : span), MAX_HOUR);
};
/** 앞선 그림을 이만큼 더 촘촘히 그려 줄여 담음. 멈춘 화면처럼 가장자리와 나뭇결이 또렷해짐 */
const OVER = 1.25;
/** 촘촘히 그린 한 장의 최대 픽셀 수와 조각 하나의 픽셀 수 */
const PICTURE_PIXELS = 2_600_000;
const PIECE_PIXELS = 140_000;
/** 이보다 큰 화면은 그래픽 메모리를 너무 많이 쓰므로 나눠 그리지 않음 */
const MAX_PIXELS = 3_200_000;
/** 재생을 시작할 때(시계를 잠깐 세워 둔 동안) 한 프레임에 그리는 조각 수 */
const PRIME = 8;
/** 가장자리 다듬기(MSAA). 모바일 GPU 는 실수 버퍼의 MSAA 를 쓰지 않고, 촘촘히 그려 줄이는 것(OVER)과 마지막 패스(SmoothEffect)로 다듬음 */
const SAMPLES = isMobileGPU() ? 0 : 4;
/** 햇빛을 받는 면만 따로 그릴 때 쓰는 층 */
const SURFACE_LAYER = 3;

interface Key {
  hour: number;
  /** 다음에 그릴 조각 */
  next: number;
  /** 이 시각에 창으로 해가 드는지. 아니면 햇빛 몫은 그리지 않음 */
  sunny: boolean;
  base: WebGLRenderTarget;
  sun: WebGLRenderTarget;
}

const FULLSCREEN = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const quadMaterial = (uniforms: Record<string, IUniform>, fragmentShader: string) =>
  new ShaderMaterial({ uniforms, vertexShader: FULLSCREEN, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });

const value = <T>(v: T): IUniform<T> => ({ value: v });

/** 화면 속 한 점의 위치를 깊이와 법선으로 되살림 (눈에서 본 상대 위치). 표면 그림은 화면의 2배 해상도 */
const SURFACE_GLSL = /* glsl */ `
uniform sampler2D normals;
uniform sampler2D depths;
uniform vec3 rayO, rayX, rayY;
uniform vec2 lens;
uniform vec2 pixel;
vec3 rayAt( vec2 ndc ) { return rayO + rayX * ndc.x + rayY * ndc.y; }
vec2 cellNdc( ivec2 q ) { return ( vec2( q ) + 0.5 ) * pixel * 0.5 - 1.0; }
vec3 normalOf( ivec2 q ) { return normalize( texelFetch( normals, q, 0 ).xyz * 2.0 - 1.0 ); }
vec3 pointAt( ivec2 q, float z ) { return rayAt( cellNdc( q ) ) * ( lens.y / ( z * 2.0 - 1.0 + lens.x ) ); }
`;

/** 햇빛을 받는 불투명한 면의 법선. 깊이는 깊이 텍스처에 */
const surfaceMaterial = () =>
  new ShaderMaterial({
    side: DoubleSide,
    blending: NoBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      #include <common>
      varying vec3 vFace;
      void main() {
        vec4 p = vec4( position, 1.0 );
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3( instanceMatrix ) * n;
        #endif
        vFace = inverseTransformDirection( normalMatrix * n, viewMatrix );
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: 'varying vec3 vFace; void main() { gl_FragColor = vec4( normalize( vFace ) * 0.5 + 0.5, 1.0 ); }',
  });

/** 화면 한 픽셀 안에 서로 다른 면이 섞여 있는 자리(가구 윤곽)를 표시 */
const EDGE_FRAGMENT = /* glsl */ `
${SURFACE_GLSL}
void main() {
  ivec2 q = ivec2( gl_FragCoord.xy ) * 2;
  float z = texelFetch( depths, q, 0 ).x;
  vec3 n = normalOf( q );
  vec3 p = pointAt( q, z );
  float edge = 0.0;
  for ( int i = 1; i < 4; i ++ ) {
    ivec2 r = q + ivec2( i & 1, i >> 1 );
    float y = texelFetch( depths, r, 0 ).x;
    if ( ( y >= 1.0 ) != ( z >= 1.0 ) ) edge = 1.0;
    else if ( y < 1.0 && ( dot( n, normalOf( r ) ) < 0.94 || abs( dot( n, pointAt( r, y ) - p ) ) > 0.004 ) ) edge = 1.0;
  }
  gl_FragColor = vec4( edge, 0.0, 0.0, 1.0 );
}`;

/**
 * 촘촘히 그린 조각을 화면 해상도로 줄여 담음. 창밖처럼 아주 밝은 표본이 가장자리를 톱니처럼 물들이지 않게
 * 밝을수록 비중을 낮춰 평균한다(화면에 보이는 밝기로 평균하는 효과). part 0 = 해 없는 방, 1 = 햇빛 몫
 */
const SHRINK_FRAGMENT = /* glsl */ `
uniform sampler2D plain;
uniform sampler2D sunny;
uniform float over;
uniform vec2 origin;
uniform float part;
vec3 shrink( sampler2D map, vec2 lo ) {
  ivec2 first = ivec2( lo + 0.001 );
  ivec2 last = textureSize( map, 0 ) - 1;
  vec3 sum = vec3( 0.0 );
  float total = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    ivec2 q = first + ivec2( i & 1, i >> 1 );
    vec2 cover = clamp( min( lo + over, vec2( q ) + 1.0 ) - max( lo, vec2( q ) ), 0.0, 1.0 );
    vec3 c = texelFetch( map, min( q, last ), 0 ).rgb;
    float k = cover.x * cover.y / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
    sum += c * k;
    total += k;
  }
  return sum / max( total, 1e-6 );
}
void main() {
  vec2 lo = ( floor( gl_FragCoord.xy ) - origin ) * over;
  vec3 c = shrink( plain, lo );
  gl_FragColor = vec4( part < 0.5 ? c : shrink( sunny, lo ) - c, 1.0 );
}`;

/** 두 시각의 그림을 섞고 지금의 햇빛 그림자를 입힘 */
const BLEND_FRAGMENT = /* glsl */ `
#include <packing>
${SURFACE_GLSL}
${SUN_SHADOW_GLSL}
uniform sampler2D baseA, baseB, sunA, sunB;
uniform sampler2D edges;
uniform sampler2D sunMap;
uniform float at;
uniform vec2 power;
uniform vec3 eye;
uniform mat4 toSun;
uniform vec3 trim; // bias, radius, normalBias

vec3 onFace( vec3 n, float c, vec2 ndc ) {
  vec3 ray = rayAt( ndc );
  float d = dot( n, ray );
  return ray * ( c / ( c < 0.0 ? min( d, -0.01 ) : max( d, 0.01 ) ) );
}
/** 표면 그림의 칸 q 가 가리키는 면이 ndc 자리에서 햇빛을 받는 정도. part = 픽셀에서 차지하는 크기 */
float sunOn( ivec2 q, vec2 ndc, float part ) {
  float z = texelFetch( depths, q, 0 ).x;
  if ( z >= 1.0 ) return 0.0;
  vec3 n = normalOf( q );
  float c = dot( n, pointAt( q, z ) );
  vec3 p = onFace( n, c, ndc );
  vec3 coord = ( toSun * vec4( eye + p + n * trim.z, 1.0 ) ).xyz;
  // 햇살이 지나는 창 구멍 밖 (화면의 대부분)
  if ( coord.x <= 0.0 || coord.x >= 1.0 || coord.y <= 0.0 || coord.y >= 1.0 ) return 0.0;
  vec3 dx = onFace( n, c, ndc + vec2( pixel.x * part, 0.0 ) ) - p;
  vec3 dy = onFace( n, c, ndc + vec2( 0.0, pixel.y * part ) ) - p;
  return sunShadow( sunMap, vec2( textureSize( sunMap, 0 ) ), 1.0, trim.x, trim.y, coord, mat3( toSun ) * dx, mat3( toSun ) * dy );
}
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  vec3 color = mix( texelFetch( baseA, p, 0 ).rgb, texelFetch( baseB, p, 0 ).rgb, at );
  if ( power.x + power.y > 0.0 ) {
    vec3 sun = texelFetch( sunA, p, 0 ).rgb * power.x + texelFetch( sunB, p, 0 ).rgb * power.y;
    if ( max( sun.r, max( sun.g, sun.b ) ) > 0.002 ) {
      float lit = 0.0;
      if ( texelFetch( edges, p, 0 ).r < 0.5 ) lit = sunOn( p * 2, ( vec2( p ) + 0.5 ) * pixel - 1.0, 1.0 );
      else for ( int i = 0; i < 4; i ++ ) {
        ivec2 q = p * 2 + ivec2( i & 1, i >> 1 );
        lit += 0.25 * sunOn( q, cellNdc( q ), 0.5 );
      }
      color += sun * lit;
    }
  }
  gl_FragColor = vec4( color, 1.0 );
}`;

/** 햇빛을 받는 불투명한 메시에만 표시를 붙임. 돌려주는 함수로 뗌 */
function markSurfaces(scene: Object3D): () => void {
  const marked: Object3D[] = [];
  scene.traverseVisible((o) => {
    const { material } = o as Mesh;
    if (!(o instanceof Mesh) || !(o.layers.isEnabled(0) || o.layers.isEnabled(DECOR_LAYER))) return;
    const m = (Array.isArray(material) ? material[0] : material) as MeshStandardMaterial;
    if (!m.isMeshStandardMaterial || m.transparent || !m.colorWrite) return;
    o.layers.enable(SURFACE_LAYER);
    marked.push(o);
  });
  return () => marked.forEach((o) => o.layers.disable(SURFACE_LAYER));
}

const picture = (width: number, height: number, filter: typeof NearestFilter | typeof LinearFilter = NearestFilter) =>
  new WebGLRenderTarget(width, height, { type: HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer: false });

export class DayBlend {
  /** 그리기에 실패해 더 쓰지 않기로 함 */
  broken = false;

  private keys: Key[] = [];
  private width = 0;
  private height = 0;
  private over = 1;
  private cell = { cols: 1, rows: 1, width: 1, height: 1 };
  private aimed = false;
  private compiled = false;

  private readonly eye = new PerspectiveCamera();
  private readonly blind = new OrthographicCamera(-0.01, 0.01, 0.01, -0.01, 0.01, 0.02);
  private readonly projection = new Matrix4();
  private readonly crop = new Matrix4();
  private readonly tiny = new WebGLRenderTarget(4, 4);

  private targets: WebGLRenderTarget[] = [];
  private plain!: WebGLRenderTarget;
  private lit!: WebGLRenderTarget;
  private surface!: WebGLRenderTarget;
  private edge!: WebGLRenderTarget;
  private out!: WebGLRenderTarget;

  private readonly view = {
    normals: value<Texture | null>(null),
    depths: value<Texture | null>(null),
    rayO: value(new Vector3()),
    rayX: value(new Vector3()),
    rayY: value(new Vector3()),
    lens: value(new Vector2()),
    pixel: value(new Vector2()),
  };
  private readonly surfaceMat = surfaceMaterial();
  private readonly edgeMat = quadMaterial(this.view, EDGE_FRAGMENT);
  private readonly shrinkMat = quadMaterial({ plain: value(null), sunny: value(null), over: value(1), origin: value(new Vector2()), part: value(0) }, SHRINK_FRAGMENT);
  private readonly blendMat = quadMaterial(
    {
      ...this.view,
      ...Object.fromEntries(['baseA', 'baseB', 'sunA', 'sunB', 'edges', 'sunMap'].map((k) => [k, value(null)])),
      at: value(0),
      power: value(new Vector2()),
      eye: value(new Vector3()),
      toSun: value(new Matrix4()),
      trim: value(new Vector3()),
    },
    BLEND_FRAGMENT,
  );
  private readonly quad = new Mesh(new PlaneGeometry(2, 2), this.blendMat);
  private readonly stage = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /** show = 장면의 빛을 이 시각의 것으로 바꿔 놓는 함수 */
  constructor(
    private readonly gl: WebGLRenderer,
    private readonly scene: Scene,
    private readonly show: (hour: number) => void,
  ) {
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.eye.matrixAutoUpdate = false;
    this.eye.matrixWorldAutoUpdate = false;
    this.blind.position.set(0, -500, 0);
    this.blind.layers.enable(DECOR_LAYER);
  }

  /** 셰이더를 뒤에서 준비. 준비가 끝났으면 true */
  warm(): boolean {
    if (this.compiled) return shadersReady(this.gl);
    this.compiled = true;
    const scene = new Scene();
    for (const m of [this.surfaceMat, this.edgeMat, this.shrinkMat, this.blendMat]) scene.add(new Mesh(this.quad.geometry, m));
    compileForEffects(this.gl, scene, this.flat);
    return false;
  }

  static fits = (width: number, height: number) => width * height <= MAX_PIXELS;

  /** 카메라나 배치가 바뀌어 그려 둔 그림을 더 쓸 수 없음 */
  reset() {
    this.keys.forEach((k) => (k.next = 0));
    this.keys = [];
    this.aimed = false;
  }

  /** 지금 시각을 만들 두 그림이 모두 있는지 */
  ready(hour: number): boolean {
    while (this.keys.length > 2 && hour >= this.keys[1].hour) this.advance();
    const [a, b] = this.keys;
    return this.aimed && !!b && hour >= a.hour - 1e-6 && hour <= b.hour + 1e-6 && this.done(a) && this.done(b);
  }

  private checked = false;

  /** 버퍼를 새로 만든 뒤 한 번만 확인. 그래픽 메모리가 모자라 그리지 못했으면 true */
  failed(): boolean {
    if (this.checked) return false;
    this.checked = true;
    const c = this.gl.getContext();
    return c.getError() !== c.NO_ERROR;
  }

  /** 시계를 세워 둔 동안 첫 두 그림을 그림. 다 그리면 ready 가 true */
  prepare(hour: number, camera: Camera, width: number, height: number) {
    if (!this.aimed || this.width !== width || this.height !== height) {
      this.aim(camera as PerspectiveCamera, width, height);
      this.keys = [];
    }
    const [a, b] = this.keys;
    if (!a || !b || hour < a.hour - 1e-6 || hour > b.hour + 1e-6) {
      const second = nextHour(hour);
      this.keys = [hour, second, nextHour(second)].map((h, i) => ({ hour: h, next: 0, sunny: false, base: this.targets[i * 2], sun: this.targets[i * 2 + 1] }));
    }
    this.work(PRIME, 2);
  }

  /** 지금 시각의 방 그림 (톤매핑 전) */
  draw(): WebGLRenderTarget {
    const { gl, scene } = this;
    const [a, b] = this.keys;
    const hour = this.hour;
    const t = b.hour > a.hour ? Math.min(1, Math.max(0, (hour - a.hour) / (b.hour - a.hour))) : 0;
    const sun = this.sun();
    const u = this.blendMat.uniforms;
    const lit = sun.intensity > 0;
    if (lit) {
      // 아무것도 보이지 않는 카메라로 그리면 그림자 맵만 새로 그려짐
      requestShadowUpdate(1);
      gl.setRenderTarget(this.tiny);
      gl.render(scene, this.blind);
      const { shadow } = sun;
      u.sunMap.value = shadow.map?.texture ?? null;
      u.toSun.value.copy(shadow.matrix);
      u.trim.value.set(shadow.bias, shadow.radius, shadow.normalBias);
    }
    u.power.value.set(lit && a.sunny ? 1 - t : 0, lit && b.sunny ? t : 0);
    u.at.value = t;
    u.baseA.value = a.base.texture;
    u.baseB.value = b.base.texture;
    u.sunA.value = a.sun.texture;
    u.sunB.value = b.sun.texture;
    u.edges.value = this.edge.texture;
    this.fill(this.blendMat, this.out);
    return this.out;
  }

  private hour = 0;

  /** 지금 시각을 알려 줌. draw·ahead 앞에 */
  at(hour: number) {
    this.hour = hour;
  }

  /** 다음 시각의 그림을 조금 그려 둠. pace = 한 프레임에 흐르는 시간 */
  ahead(pace: number) {
    const last = this.keys.findIndex((k) => !this.done(k));
    if (last < 1) return;
    const key = this.keys[last];
    const frames = Math.max(1, (this.keys[last - 1].hour - this.hour) / Math.max(pace, 1e-4) - 2);
    this.work(Math.min(4, Math.max(1, Math.ceil((this.total(key) - key.next) / frames))), this.keys.length);
  }

  dispose() {
    this.reset();
    this.free();
    this.tiny.dispose();
    [this.surfaceMat, this.edgeMat, this.shrinkMat, this.blendMat].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }

  /** 그림 버퍼의 그래픽 메모리를 돌려줌. 다음에 재생하면 새로 만듦 */
  free() {
    this.reset();
    if (!this.width) return;
    [...this.targets, this.plain, this.lit, this.surface, this.edge, this.out].forEach((t) => {
      t.depthTexture?.dispose();
      t.dispose();
    });
    this.width = this.height = 0;
  }

  private total = (k: Key) => this.cell.cols * this.cell.rows * (k.sunny ? 2 : 1);
  /** 첫 조각을 그려 봐야 해가 드는 시각인지 알 수 있음 */
  private done = (k: Key) => k.next > 0 && k.next >= this.total(k);

  /** 지난 시각의 그림을 다음 시각을 그릴 자리로 돌려씀 */
  private advance() {
    const [old] = this.keys;
    this.keys.shift();
    const end = this.keys[this.keys.length - 1].hour;
    if (end < MAX_HOUR) this.keys.push({ ...old, hour: nextHour(end), next: 0, sunny: false });
  }

  private sun(): DirectionalLight {
    let found: DirectionalLight | null = null;
    this.scene.traverse((o) => {
      if ((o as DirectionalLight).isDirectionalLight) found = o as DirectionalLight;
    });
    if (!found) throw new Error('no sun');
    return found;
  }

  private fill(material: ShaderMaterial, target: WebGLRenderTarget) {
    this.quad.material = material;
    this.gl.setRenderTarget(target);
    const { autoClear } = this.gl;
    this.gl.autoClear = false;
    this.gl.render(this.stage, this.flat);
    this.gl.autoClear = autoClear;
  }

  /** 아직 덜 그린 가장 앞선 시각의 조각을 n 개 그림 */
  private work(n: number, keys: number) {
    const key = this.keys.slice(0, keys).find((k) => !this.done(k));
    if (!key) return;
    this.show(key.hour);
    const sun = this.sun();
    if (key.next === 0) key.sunny = sun.intensity > 0;
    const { intensity } = sun;
    const strength = sun.shadow.intensity;
    sun.shadow.intensity = 0;
    const { matrixWorldAutoUpdate } = this.scene;
    keepShadowMap(() => {
      for (let i = 0; i < n && !this.done(key); i++) {
        const tile = key.sunny ? key.next >> 1 : key.next;
        const sunny = key.sunny && key.next % 2 === 1;
        sun.intensity = sunny ? intensity : 0;
        this.piece(key, tile, sunny);
        key.next++;
        this.scene.matrixWorldAutoUpdate = false;
      }
    });
    this.scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
    sun.intensity = intensity;
    sun.shadow.intensity = strength;
  }

  private piece(key: Key, tile: number, sunny: boolean) {
    const { gl, cell, eye, width, height } = this;
    const x = (tile % cell.cols) * cell.width;
    const y = Math.floor(tile / cell.cols) * cell.height;
    // 전체 화면 가운데 이 조각만 크게 비추는 투영
    const [sx, sy] = [width / cell.width, height / cell.height];
    const [cx, cy] = [(2 * x + cell.width) / width - 1, (2 * y + cell.height) / height - 1];
    this.crop.set(sx, 0, 0, -cx * sx, 0, sy, 0, -cy * sy, 0, 0, 1, 0, 0, 0, 0, 1);
    eye.projectionMatrix.multiplyMatrices(this.crop, this.projection);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    gl.setRenderTarget(sunny ? this.lit : this.plain);
    gl.render(this.scene, eye);
    if (key.sunny && !sunny) return;

    const u = this.shrinkMat.uniforms;
    u.plain.value = this.plain.texture;
    u.sunny.value = this.lit.texture;
    u.over.value = this.over;
    u.origin.value.set(x, y);
    const area = new Vector4(x, y, Math.min(cell.width, width - x), Math.min(cell.height, height - y));
    for (const part of key.sunny ? [0, 1] : [0]) {
      const target = part ? key.sun : key.base;
      u.part.value = part;
      target.viewport.copy(area);
      this.fill(this.shrinkMat, target);
      target.viewport.set(0, 0, width, height);
    }
  }

  /** 카메라와 화면 크기를 잡고, 햇빛 그림자를 계산할 면의 법선과 깊이를 그려 둠 */
  private aim(camera: PerspectiveCamera, width: number, height: number) {
    this.allocate(width, height);
    const { gl, eye, view } = this;
    eye.matrixWorld.copy(camera.matrixWorld);
    eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
    eye.near = camera.near;
    eye.far = camera.far;
    this.projection.copy(camera.projectionMatrix);

    // 눈에서 화면의 각 자리로 가는 길 (앞쪽으로 1m 갈 때의 이동)
    const inverse = camera.projectionMatrixInverse;
    const way = (x: number, y: number) => {
      const p = new Vector3(x, y, 0.5).applyMatrix4(inverse);
      return p.divideScalar(-p.z).applyMatrix4(new Matrix4().extractRotation(camera.matrixWorld));
    };
    const middle = way(0, 0);
    view.rayO.value.copy(middle);
    view.rayX.value.copy(way(1, 0)).sub(middle);
    view.rayY.value.copy(way(0, 1)).sub(middle);
    const e = camera.projectionMatrix.elements;
    view.lens.value.set(e[10], e[14]);
    view.pixel.value.set(2 / width, 2 / height);
    this.blendMat.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);

    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrixInverse.copy(inverse);
    eye.layers.set(SURFACE_LAYER);
    const unmark = markSurfaces(this.scene);
    const { overrideMaterial } = this.scene;
    this.scene.overrideMaterial = this.surfaceMat;
    try {
      gl.setRenderTarget(this.surface);
      gl.render(this.scene, eye);
    } finally {
      this.scene.overrideMaterial = overrideMaterial;
      unmark();
      eye.layers.mask = camera.layers.mask;
    }
    view.normals.value = this.surface.texture;
    view.depths.value = this.surface.depthTexture;
    this.fill(this.edgeMat, this.edge);
    this.aimed = true;
  }

  private allocate(width: number, height: number) {
    if (this.width === width && this.height === height) return;
    this.free();
    this.width = width;
    this.height = height;
    this.checked = false;
    // 조각의 크기가 화면 픽셀로 4의 배수면 1.25배로 그려도 조각의 경계가 픽셀 경계와 맞음
    const over = Math.sqrt(PICTURE_PIXELS / (width * height));
    this.over = over >= OVER ? OVER : 1;
    const pieces = Math.max(1, Math.round((width * height * this.over ** 2) / PIECE_PIXELS));
    const cols = Math.max(1, Math.round(Math.sqrt((pieces * width) / height / 1.6)));
    const rows = Math.max(1, Math.round(pieces / cols));
    const snap = (total: number, parts: number) => Math.ceil(total / parts / 4) * 4;
    this.cell = { cols, rows, width: snap(width, cols), height: snap(height, rows) };
    this.cell.cols = Math.ceil(width / this.cell.width);
    this.cell.rows = Math.ceil(height / this.cell.height);

    this.targets = Array.from({ length: 6 }, () => picture(width, height));
    const piece = () => new WebGLRenderTarget(this.cell.width * this.over, this.cell.height * this.over, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, samples: SAMPLES, resolveDepthBuffer: false });
    this.plain = piece();
    this.lit = piece();
    this.surface = new WebGLRenderTarget(width * 2, height * 2, { minFilter: NearestFilter, magFilter: NearestFilter });
    this.surface.depthTexture = new DepthTexture(width * 2, height * 2, UnsignedIntType);
    this.edge = new WebGLRenderTarget(width, height, { minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    this.out = picture(width, height, LinearFilter);
  }
}
