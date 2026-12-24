import { HalfFloatType, NearestFilter, RGBAFormat, WebGLRenderTarget, type Texture } from 'three';
import { pass, type Screen } from './screen';

/**
 * 경계를 지키는 노이즈 완화 (À-trous 웨이블릿, SVGF 의 공간 필터).
 * 빛을 면의 색으로 나눠 '빛의 양'만 부드럽게 하고 다시 곱하므로 나뭇결·직조·글자는 흐려지지 않는다.
 * 얼마나 흔들리는 자리인지(분산)를 화소마다 어림해, 잡음이 없는 자리는 거의 건드리지 않는다.
 */

const COMMON = /* glsl */ `
uniform highp sampler2D guideBase;
uniform highp sampler2D guideNormal;
uniform highp sampler2D guidePlace;
uniform highp sampler2D guideSky;
vec3 baseOf(ivec2 p) { return texelFetch(guideBase, p, 0).rgb + 0.02; }
/** 그림에서 창밖 풍경을 빼고 면의 색으로 나눈 '빛의 양' */
vec3 lightOf(sampler2D picture, ivec2 p) { return (texelFetch(picture, p, 0).rgb - texelFetch(guideSky, p, 0).rgb) / baseOf(p); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/** 같은 면에 있는지: 법선이 비슷하고, 가운데 점의 평면에서 벗어나지 않음. 창밖은 창밖끼리 (유리에 비친 방 안의 빛만 남아 있음) */
float same(vec4 n, vec3 x, ivec2 q, float loose) {
  vec4 m = texelFetch(guideNormal, q, 0);
  float a = dot(n.xyz, n.xyz);
  float b = dot(m.xyz, m.xyz);
  if (a < 0.01 || b < 0.01) return a < 0.01 && b < 0.01 ? 1.0 : 0.0;
  if (abs(a - b) > 0.5) return 0.0;
  vec3 d = texelFetch(guidePlace, q, 0).xyz - x;
  return pow(clamp(dot(n.xyz, m.xyz) / sqrt(a * b), 0.0, 1.0), 48.0) * exp(-abs(dot(d, n.xyz)) / loose);
}
/** 두 면이 섞인 모서리 화소인지 (평균 낸 법선은 섞일수록 짧아짐) */
bool isEdge(vec4 n) { return abs(dot(n.xyz, n.xyz) - 0.49) < 0.48; }
/** 비슷한 비율로 섞인 화소인지: 모서리를 따라 늘어선 화소끼리 */
float alike(vec4 n, vec3 base, ivec2 q) {
  vec3 turn = n.xyz - texelFetch(guideNormal, q, 0).xyz;
  vec3 tint = base - baseOf(q);
  return exp(-24.0 * dot(turn, turn) - 12.0 * dot(tint, tint));
}
`;

const HALVES = /* glsl */ `
layout(location = 0) out highp vec4 outA;
layout(location = 1) out highp vec4 outB;
`;

/**
 * 표본을 앞뒤 절반으로 나눈 두 그림 A·B 의 빛의 양과 분산.
 * 두 그림의 잡음은 서로 상관이 없으므로 차이가 곧 잡음의 크기이고,
 * 거를 때 상대 그림을 보고 섞을 이웃을 고르면 잡음끼리 뭉친 얼룩이 남지 않음
 */
const START = /* glsl */ `
${COMMON}
${HALVES}
uniform highp sampler2D picture;
uniform highp sampler2D earlier;
/** A(먼저 떠 둔 그림)에 담긴 표본의 비율 */
uniform float share;
uniform float calm;
uniform int reach;
vec3 lightA(ivec2 p) { return lightOf(earlier, p); }
vec3 lightB(ivec2 p) { return (lightOf(picture, p) - lightOf(earlier, p) * share) / (1.0 - share); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(picture, 0) - 1;
  vec4 n = texelFetch(guideNormal, p, 0);
  vec3 x = texelFetch(guidePlace, p, 0).xyz;
  vec3 a = lightA(p);
  vec3 b = lightB(p);
  float sum = 0.0;
  float total = 0.0;
  vec2 top = vec2(0.0);
  for (int j = -reach; j <= reach; j++) {
    for (int i = -reach; i <= reach; i++) {
      ivec2 q = clamp(p + ivec2(i, j), ivec2(0), end);
      vec2 l = vec2(lum(lightA(q)), lum(lightB(q)));
      float d = l.x - l.y;
      float k = i == 0 && j == 0 ? 1.0 : same(n, x, q, 0.03);
      sum += k * min(d * d, 16.0);
      total += k;
      if ((i != 0 || j != 0) && abs(i) + abs(j) <= 2 && k > 0.2) top = max(top, l);
    }
  }
  // 혼자 튀는 흰 점만 누름. 이웃 최댓값에서 바로 자르면 잡음이 큰 어두운 구석이 통째로 어두워짐
  top *= calm;
  float la = lum(a);
  float lb = lum(b);
  if (top.x > 0.0 && la > top.x) a *= top.x / la;
  if (top.y > 0.0 && lb > top.y) b *= top.y / lb;
  outA = vec4(a, sum / total * (1.0 - share));
  outB = vec4(b, sum / total * share);
}`;

const FILTER = /* glsl */ `
${COMMON}
${HALVES}
uniform highp sampler2D halfA;
uniform highp sampler2D halfB;
uniform int stride;
uniform int reach;
uniform float strength;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(halfA, 0) - 1;
  vec4 a = texelFetch(halfA, p, 0);
  vec4 b = texelFetch(halfB, p, 0);
  vec4 n = texelFetch(guideNormal, p, 0);
  vec3 x = texelFetch(guidePlace, p, 0).xyz;
  float la = lum(a.rgb);
  float lb = lum(b.rgb);
  float ea = strength * sqrt(max(a.a, 0.0)) + 1e-3;
  float eb = strength * sqrt(max(b.a, 0.0)) + 1e-3;
  bool edge = isEdge(n);
  vec3 base = baseOf(p);
  vec4 sa = vec4(0.0);
  vec4 sb = vec4(0.0);
  vec2 total = vec2(0.0);
  for (int j = -reach; j <= reach; j++) {
    for (int i = -reach; i <= reach; i++) {
      ivec2 o = p + ivec2(i, j) * stride;
      if (any(lessThan(o, ivec2(0))) || any(greaterThan(o, end))) continue;
      vec4 qa = texelFetch(halfA, o, 0);
      vec4 qb = texelFetch(halfB, o, 0);
      float k = (i == 0 ? 0.375 : abs(i) == 1 ? 0.25 : 0.0625) * (j == 0 ? 0.375 : abs(j) == 1 ? 0.25 : 0.0625);
      vec2 w = vec2(k);
      if (i != 0 || j != 0) w *= (edge ? alike(n, base, o) : same(n, x, o, 0.012 + 0.004 * float(stride))) * exp(-abs(vec2(lum(qb.rgb) - lb, lum(qa.rgb) - la)) / vec2(eb, ea));
      sa += vec4(qa.rgb * w.x, qa.a * w.x * w.x);
      sb += vec4(qb.rgb * w.y, qb.a * w.y * w.y);
      total += w;
    }
  }
  outA = sa / vec4(vec3(total.x), total.x * total.x);
  outB = sb / vec4(vec3(total.y), total.y * total.y);
}`;

/**
 * 두 절반을 합치고 면의 색을 다시 곱함. 모서리 화소는 함께 평균 낼 이웃이 적어 잡음이 남으므로,
 * 잡음만큼만 다르면 둘레 면의 빛으로 바꾸고, 잡음으로 설명되지 않을 만큼 다르면(또렷한 모서리) 그대로 둠
 */
const FINISH = /* glsl */ `
${COMMON}
uniform highp sampler2D halfA;
uniform highp sampler2D halfB;
uniform float share;
uniform float trust;
uniform int reach;
vec3 whole(ivec2 p) { return mix(texelFetch(halfB, p, 0).rgb, texelFetch(halfA, p, 0).rgb, share); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(halfA, 0) - 1;
  vec3 light = whole(p);
  vec4 n = texelFetch(guideNormal, p, 0);
  if (isEdge(n)) {
    vec4 around = vec4(0.0);
    for (int j = -reach; j <= reach; j++) {
      for (int i = -reach; i <= reach; i++) {
        ivec2 q = clamp(p + ivec2(i, j), ivec2(0), end);
        vec4 m = texelFetch(guideNormal, q, 0);
        if (dot(m.xyz, m.xyz) < 0.01 || isEdge(m)) continue;
        around += vec4(whole(q), 1.0) * (0.05 + max(dot(n.xyz, m.xyz), 0.0)) / float(i * i + j * j);
      }
    }
    if (around.a > 0.0) {
      vec3 guess = around.rgb / around.a;
      float gap = lum(light) - lum(guess);
      float noise = share * share * texelFetch(halfA, p, 0).a + (1.0 - share) * (1.0 - share) * texelFetch(halfB, p, 0).a;
      light = mix(guess, light, gap * gap / (gap * gap + trust * noise + 1e-6));
    }
  }
  gl_FragColor = vec4(max(light * baseOf(p) + texelFetch(guideSky, p, 0).rgb, 0.0), 1.0);
}`;

export interface Guides {
  base: Texture;
  normal: Texture;
  place: Texture;
  /** 창밖 풍경 (잡음이 없으므로 거르지 않고 그대로 더함) */
  sky: Texture;
}

export const halfTarget = () => new WebGLRenderTarget(1, 1, { format: RGBAFormat, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });

const twin = () => new WebGLRenderTarget(1, 1, { count: 2, format: RGBAFormat, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });

export class Denoiser {
  private guide = { guideBase: { value: null as Texture | null }, guideNormal: { value: null as Texture | null }, guidePlace: { value: null as Texture | null }, guideSky: { value: null as Texture | null } };
  private input = { picture: { value: null as Texture | null }, earlier: { value: null as Texture | null } };
  private share = { value: 0.5 };
  private start = pass(START, { ...this.guide, ...this.input, share: this.share, calm: { value: 3 }, reach: { value: 2 } }, true);
  private filter = pass(FILTER, { ...this.guide, halfA: { value: null }, halfB: { value: null }, stride: { value: 1 }, reach: { value: 2 }, strength: { value: 1.6 } }, true);
  private finish = pass(FINISH, { ...this.guide, halfA: { value: null }, halfB: { value: null }, share: this.share, trust: { value: 2 }, reach: { value: 3 } });
  private buffers = [twin(), twin()];
  /** 이웃을 보는 간격. 갈수록 넓게 */
  strides = [1, 2, 4, 8, 16];
  readonly output = halfTarget();

  readonly materials = [this.start, this.filter, this.finish];

  /** samples 장을 모은 picture 를, 그보다 먼저 earlierSamples 장일 때 떠 둔 그림을 써서 둘로 나눠 다듬음 */
  run(screen: Screen, input: { picture: Texture; samples: number; earlier: Texture; earlierSamples: number; guides: Guides; width: number; height: number }) {
    const { width, height, guides, samples, earlierSamples } = input;
    for (const b of [...this.buffers, this.output]) b.setSize(width, height);
    this.guide.guideBase.value = guides.base;
    this.guide.guideNormal.value = guides.normal;
    this.guide.guidePlace.value = guides.place;
    this.guide.guideSky.value = guides.sky;
    this.share.value = earlierSamples / samples;
    let [a, b] = this.buffers;
    this.input.picture.value = input.picture;
    this.input.earlier.value = input.earlier;
    screen.draw(this.start, a);
    for (const stride of this.strides) {
      [this.filter.uniforms.halfA.value, this.filter.uniforms.halfB.value] = a.textures;
      this.filter.uniforms.stride.value = stride;
      screen.draw(this.filter, b);
      [a, b] = [b, a];
    }
    [this.finish.uniforms.halfA.value, this.finish.uniforms.halfB.value] = a.textures;
    screen.draw(this.finish, this.output);
    return this.output.texture;
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    [...this.buffers, this.output].forEach((t) => t.dispose());
  }
}
