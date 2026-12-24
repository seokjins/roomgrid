/**
 * 실내 전용 패스 트레이싱 셰이더.
 *
 * three-gpu-pathtracer 의 기본 셰이더는 안개·코팅·무지개 막·환경맵 표본처럼 원룸에 필요 없는 기능까지 모두 담고 있어
 * 내장 GPU 노트북에서 준비(컴파일)에만 30초가 넘게 걸린다. 렌더러·장면 병합·BVH 는 라이브러리 것을 그대로 쓰고,
 * 셰이더만 방 안에 필요한 것으로 다시 썼다: 창(면광원) + 해 + 조명, 확산·광택 반사, 얇은 판유리, 모루유리, 비치는 천, 거울.
 *
 * D3D 컴파일러가 반복을 모두 펼치려다 준비 시간이 몇 배로 늘거나 드라이버가 멈추지 않게, 반복 횟수는 실행할 때 정하는 값(uniform)으로 두고
 * 반복문 안에서는 미분이 필요한 texture() 를 쓰지 않는다.
 */

/** 데이터 텍스처의 가로 칸 수 (2의 거듭제곱이라 나눗셈 없이 자리를 찾음) */
export const ROW = 2048;
/** BVH 를 내려가며 미뤄 둘 수 있는 가지 수 = 허용하는 나무 깊이 */
export const STACK = 32;
/** 꺾인 자리마다 쓰는 난수 묶음(vec4) 수, 한 표본에서 쓰는 줄 수 */
export const RANDOM = { perStep: 3, steps: 20 };
/** 재질 하나가 차지하는 칸 */
export const MATERIAL_TEXELS = 5;
/** 광원 하나가 차지하는 칸 */
export const LIGHT_TEXELS = 4;

/** 재질의 종류 (삼각형 첫 칸의 w 에도 같은 값을 넣어, 그림자 광선이 막는 면인지 바로 앎) */
export const KIND = {
  /** 빛을 막는 보통 면 */
  solid: 0,
  /** 얇은 판유리 (창·액자) */
  pane: 1,
  /** 모루유리: 들어가고 나올 때 꺾임 */
  fluted: 2,
  /** 비치는 천 (커튼·롤스크린) */
  cloth: 3,
  /** 거울 */
  mirror: 4,
  /** 켜진 전구: 눈에는 보이지만 그 자리에 둔 광원의 빛을 막지 않음 */
  bulb: 5,
} as const;

/** 발광면의 성질 (비트로 겹쳐 씀) */
export const GLOW = {
  /** 광원 목록에 따로 있어, 눈에 바로 보일 때만 셈 (되튄 빛에서 두 번 세지 않음) */
  listed: 1,
  /** 아주 밝아 되튄 빛이 드러나지 않으므로 여기서 길을 끝냄 (등갓 안쪽에서 빛이 튀는 것도 막음) */
  end: 2,
} as const;

/** 비치는 천에 부딪힌 빛 가운데 뒤로 퍼져 나가는 비율 (나머지는 앞으로 되튐) */
const CLOTH_THROUGH = 0.45;

export const LIGHT = { window: 0, rect: 1, disc: 2, ball: 3 } as const;

/** 길잡이: 면의 색(빛나는 화면은 그 그림까지)과 법선을 적고 끝냄 */
const GUIDE_END = `if (m2.w >= 0.0) {
      vec3 c = readMap(m2.w, uv, lod).rgb;
      emit *= c * c;
    }
    gBase = carry * (base * (1.0 - m1.w) + mix(vec3(0.04 * m3.y), base, m1.w) + emit);
    gNormal = n;
    gFar = walked;
    STOP;`;

/** 면에 닿은 뒤: 스스로 내는 빛 + 광원 하나를 골라 바로 이어 봄 + 다음 방향으로 되튐 */
const SHADE = `if (maxOf(emit) > 0.0) {
      if (m2.w >= 0.0) {
        vec3 c = readMap(m2.w, uv, lod).rgb;
        emit *= c * c;
      }
      int glow = int(m3.w);
      if (eye || (glow & ${GLOW.listed}) == 0) light += carry * emit;
      if ((glow & ${GLOW.end}) != 0) STOP;
    }

    vec3 v = cloth ? n : -d;
    float nv = dot(n, v);
    if (nv < 0.02) n = normalize(n + v * (0.02 - nv));
    sN = n;
    sV = v;
    float metal = m1.w;
    sBase = base * (1.0 - metal);
    sF90 = mix(m3.y, 1.0, metal);
    sF0 = mix(vec3(0.04 * m3.y), base, metal);
    sAlpha = max(rough * rough, eye ? 0.003 : 0.18);
    sSheen = m3.z;
    if (cloth) {
      sF0 = vec3(0.0);
      sF90 = 0.0;
      sSheen = 0.0;
    }
    if (sSheen > 0.0) {
      vec4 m4 = texelFetch(mats, ivec2(4, m), 0);
      sSheenColor = m4.rgb;
      sSheenA = m4.w * m4.w;
    }
    float shine = maxOf(sF0 + (sF90 - sF0) * pow5(1.0 - clamp(dot(n, v), 0.0, 1.0)));
    sSpec = cloth ? 0.0 : clamp(shine / (shine + maxOf(sBase) + 1e-4), 0.12, 0.95);
    vec3 origin = p + ng * EPS;

    // ── 광원 하나를 골라 바로 이어 봄 ──
    vec3 toward = vec3(0.0);
    vec3 power = vec3(0.0);
    float reach = 0.0;
    float mine = -1.0;
    float sum = 0.0;
    float weight = 0.0;
    int chosen = 0;
    float dart = dice.w;
    for (int i = 0; i < lampCount; i++) {
      float w = weigh(i, origin, n);
      sum += w;
      float odds = w / max(sum, 1e-20);
      if (dart < odds) {
        chosen = i;
        weight = w;
        dart /= odds;
      } else dart = (dart - odds) / (1.0 - odds);
    }
    // 해는 창을 지나오는 자리에서만 고름: 창밖으로 이어지지 않는 대부분의 자리는 헛수고를 하지 않음
    float sunShare = 0.0;
    vec3 sun = sunDir;
    if (sunColor.x > 0.0) {
      mat3 frame = basis(sunDir);
      float a = 2.0 * PI * dice.x;
      sun = normalize(sunDir + frame * vec3(vec2(cos(a), sin(a)) * (sunSize * sqrt(dice.y)), 0.0));
      if (dot(sun, ng) > 0.0) {
        for (int i = 0; i < windowCount; i++) {
          vec4 c = lamp(i, 0);
          vec4 u = lamp(i, 2);
          vec4 w = lamp(i, 3);
          vec3 q = cross(u.xyz, w.xyz) / w.w;
          float facing = -dot(sun, q);
          if (facing <= 0.0) continue;
          q = origin + sun * (dot(origin - c.xyz, q) / facing) - c.xyz;
          if (abs(dot(q, u.xyz)) < 0.5 * dot(u.xyz, u.xyz) && abs(dot(q, w.xyz)) < 0.5 * dot(w.xyz, w.xyz)) sunShare = sum > 0.0 ? 0.5 : 1.0;
        }
      }
    }
    if (dice.z < sunShare) {
      toward = sun;
      reach = FAR;
      power = sunColor * lampGain / sunShare;
    } else if (weight > 0.0) {
      vec4 c = lamp(chosen, 0);
      vec3 g = lamp(chosen, 1).rgb * lampGain;
      vec4 u = lamp(chosen, 2);
      vec4 w = lamp(chosen, 3);
      float odds = weight / sum * (1.0 - sunShare);
      int type = int(c.w);
      if (type == ${LIGHT.ball}) {
        // 전구: 받는 쪽을 보는 작은 원판에서 나오는 빛
        vec3 l = normalize(c.xyz - origin);
        float a = 2.0 * PI * dice.x;
        vec3 q = c.xyz + basis(l) * vec3(vec2(cos(a), sin(a)) * (w.w * sqrt(dice.y)), 0.0) - origin;
        reach = length(q);
        toward = q / reach;
        power = g / (max(reach * reach, 0.01) * odds);
      } else if (type == ${LIGHT.disc}) {
        vec2 s = 0.5 * sqrt(dice.x) * vec2(cos(2.0 * PI * dice.y), sin(2.0 * PI * dice.y));
        vec3 q = c.xyz + u.xyz * s.x + w.xyz * s.y - origin;
        reach = length(q);
        toward = q / reach;
        power = g * (w.w * max(0.0, -dot(toward, normalize(cross(u.xyz, w.xyz)))) / (max(reach * reach, 1e-3) * odds));
      } else {
        Quad s = seen(origin, c.xyz, u.xyz, w.xyz);
        // 빛은 u×v 쪽으로만 나감
        if (s.z0 < -1e-4) {
          vec3 q = pickOn(s, dice.xy);
          reach = length(q);
          toward = q / reach;
          mine = odds / s.size;
          power = glowOf(chosen, toward) / mine;
        }
      }
      reach -= 2e-3;
    }
    if (maxOf(power) > 0.0 && dot(toward, ng) > 0.0) {
      float pdf;
      vec3 f = reflectance(toward, pdf) * power * carry;
      if (mine > 0.0) f *= mine * mine / (mine * mine + pdf * pdf);
      if (maxOf(f) > 1e-5) {
        f *= passing(origin, toward, reach);
        light += f * min(1.0, (eye ? 12.0 : fireLimit) / max(maxOf(f), 1e-4));
      }
    }

    // ── 다음 방향으로 되튐 ──
    if (++depth >= maxDepth) STOP;
    vec4 r = rnd(0);
    d = scatter(r);
    if (dot(d, ng) <= 0.0) STOP;
    vec3 f = reflectance(d, chance);
    if (chance <= 1e-6) STOP;
    carry *= f / chance;
    if (depth >= 2) {
      float keep = clamp(maxOf(carry), 0.05, 0.95);
      if (r.w >= keep) STOP;
      carry /= keep;
    }
    o = origin;
    from = origin;
    fromN = n;
    share = sum > 0.0 ? (1.0 - sunShare) / sum : 0.0;
    // 거친 면에서 되튄 빛은 넓게 퍼지므로 무늬를 그만큼 흐리게 읽음
    spread = max(spread, chance > 50.0 ? 0.004 : 0.06);
    walked = 0.0;
    eye = false;`;

/**
 * 셰이더 두 벌을 같은 글에서 만듦.
 *  - trace: 표본 하나의 빛 (누적은 라이브러리의 렌더러가 함)
 *  - guide: 눈에 처음 보이는 면의 색·법선·위치와 창밖 풍경 (노이즈를 지울 때 경계와 무늬를 지키는 길잡이)
 */
const build = (guide: boolean) => /* glsl */ `
#define PI 3.141592653589793
#define LEAF 0x80000000u
#define NONE 0xffffffffu
#define FAR 1e5
#define EPS 1e-4
// 길 끝내기. 여기서 break 를 쓰면 D3D 컴파일러가 반복을 펼치려다 실패함
#define STOP { step = maxSteps; continue; }

uniform vec2 resolution;
uniform float opacity;
uniform mat4 cameraWorldMatrix;
uniform mat4 invProjectionMatrix;
uniform highp sampler2D stratifiedTexture;

uniform highp usampler2D nodes;
uniform highp sampler2D tris;
uniform highp sampler2D verts;
uniform highp sampler2D mats;
uniform highp sampler2D lamps;
uniform highp sampler2DArray smallMaps;
uniform highp sampler2DArray largeMaps;
uniform highp sampler2D skyMap;
uniform vec3 boxMin;
uniform vec3 boxScale;
uniform int windowCount;
uniform int areaCount;
uniform int lampCount;
uniform vec3 lampGain;
uniform vec3 groundTint;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float sunSize;
uniform vec2 skyFront;
uniform vec3 skyScale;
uniform float pixelAngle;
uniform int maxDepth;
uniform int maxSteps;
uniform float fireLimit;

varying vec2 vUv;
${
  guide
    ? `layout(location = 0) out highp vec4 outBase;
layout(location = 1) out highp vec4 outNormal;
layout(location = 2) out highp vec4 outPlace;
layout(location = 3) out highp vec4 outSky;`
    : ''
}

ivec2 at(uint i) { return ivec2(int(i & ${ROW - 1}u), int(i >> ${Math.log2(ROW)}u)); }
vec4 lamp(int i, int k) { return texelFetch(lamps, ivec2(k, i), 0); }

// ── 난수: 저불일치 수열(CPU 에서 만듦)을 화소·차원마다 다른 값만큼 밀어 씀 (pcg4d) ──
// 모든 차원을 같은 값으로 밀면 이웃 화소를 평균 내도 사라지지 않는 얼룩이 남음
int rowNow = 0;
vec4 rnd(int k) {
  uvec4 v = uvec4(uvec2(gl_FragCoord.xy), rowNow, k) * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  return fract(texelFetch(stratifiedTexture, ivec2(k, rowNow), 0) + vec4(v) * 2.3283064e-10);
}

float pow5(float x) { float y = x * x; return y * y * x; }
float maxOf(vec3 v) { return max(v.x, max(v.y, v.z)); }

mat3 basis(vec3 n) {
  float s = n.z >= 0.0 ? 1.0 : -1.0;
  float a = -1.0 / (s + n.z);
  float b = n.x * n.y * a;
  return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n);
}

// ── 광선과 방의 만남 ──
/** 미뤄 둔 가지. 함수 안에 두면 부를 때마다 0 으로 다시 채우므로 바깥에 하나만 둠 */
uint stack[${STACK}];
struct Ray { vec3 o; vec3 d; vec3 mul; vec3 add; };

Ray aim(vec3 o, vec3 d) {
  // 축과 나란한 광선도 나눗셈이 터지지 않게
  vec3 safe = vec3(abs(d.x) < 1e-7 ? 1e-7 : d.x, abs(d.y) < 1e-7 ? 1e-7 : d.y, abs(d.z) < 1e-7 ? 1e-7 : d.z);
  vec3 inv = 1.0 / safe;
  return Ray(o, d, boxScale * inv, (boxMin - o) * inv);
}

/** 상자 두 개를 한 번에: 들어가는 거리 (만나지 않으면 음수) */
float enter(uvec4 box, Ray r, float far) {
  vec3 a = vec3(box.xyz & 0xffffu) * r.mul + r.add;
  vec3 b = vec3(box.xyz >> 16u) * r.mul + r.add;
  vec3 lo = min(a, b);
  vec3 hi = max(a, b);
  float n = max(max(lo.x, lo.y), max(lo.z, 0.0));
  float f = min(min(hi.x, hi.y), min(hi.z, far));
  return n <= f ? n : -1.0;
}

/** 삼각형: xyz = 거리·u·v, 만나지 않으면 거리 -1 */
vec3 cross3(vec3 o, vec3 d, vec3 v0, vec3 e1, vec3 e2) {
  vec3 p = cross(d, e2);
  float inv = 1.0 / dot(e1, p);
  vec3 s = o - v0;
  float u = dot(s, p) * inv;
  vec3 q = cross(s, e1);
  float v = dot(d, q) * inv;
  float t = dot(e2, q) * inv;
  return u >= -1e-5 && v >= -1e-5 && u + v <= 1.00001 && t > 0.0 ? vec3(t, u, v) : vec3(-1.0);
}

/** 가장 가까운 면 */
uint nearest(vec3 o, vec3 d, out vec3 hit) {
  Ray r = aim(o, d);
  int top = 0;
  uint node = 0u;
  uint found = NONE;
  hit = vec3(FAR, 0.0, 0.0);
  while (true) {
    if ((node & LEAF) != 0u) {
      uint i = node & 0xffffffu;
      uint end = i + ((node >> 24u) & 0x7fu);
      for (; i < end; i++) {
        vec3 h = cross3(o, d, texelFetch(tris, at(i * 3u), 0).xyz, texelFetch(tris, at(i * 3u + 1u), 0).xyz, texelFetch(tris, at(i * 3u + 2u), 0).xyz);
        if (h.x > 0.0 && h.x < hit.x) {
          hit = h;
          found = i;
        }
      }
    } else {
      uvec4 a = texelFetch(nodes, at(node * 2u), 0);
      uvec4 b = texelFetch(nodes, at(node * 2u + 1u), 0);
      float ta = enter(a, r, hit.x);
      float tb = enter(b, r, hit.x);
      if (ta >= 0.0 && tb >= 0.0) {
        bool swap = tb < ta;
        stack[top++] = swap ? a.w : b.w;
        node = swap ? b.w : a.w;
        continue;
      }
      if (ta >= 0.0 || tb >= 0.0) {
        node = ta >= 0.0 ? a.w : b.w;
        continue;
      }
    }
    if (top == 0) break;
    node = stack[--top];
  }
  return found;
}

/** 얇은 판유리 앞뒤 면의 반사를 합친 비율. 저반사 유리처럼 낮춰, 밤에 창밖 풍경이 방 안 모습에 묻히지 않게 */
float paneFresnel(float c) {
  float f = 0.022 + 0.978 * pow5(1.0 - c);
  return 2.0 * f / (1.0 + f);
}

/** 두 점 사이를 지나온 빛의 비율: 막히면 0, 유리·천을 지나면 그만큼 줄어듦 (지나는 순서와 상관없어 한 번에 셈) */
vec3 passing(vec3 o, vec3 d, float far) {
  Ray r = aim(o, d);
  int top = 0;
  uint node = 0u;
  vec3 left = vec3(1.0);
  while (true) {
    if ((node & LEAF) != 0u) {
      uint i = node & 0xffffffu;
      uint end = i + ((node >> 24u) & 0x7fu);
      for (; i < end; i++) {
        vec4 a = texelFetch(tris, at(i * 3u), 0);
        vec4 b = texelFetch(tris, at(i * 3u + 1u), 0);
        vec4 c = texelFetch(tris, at(i * 3u + 2u), 0);
        vec3 h = cross3(o, d, a.xyz, b.xyz, c.xyz);
        if (h.x > 0.0 && h.x < far) {
          if (a.w < 0.5 || a.w == 4.0) return vec3(0.0);
          if (a.w == 1.0) left *= 1.0 - paneFresnel(abs(dot(d, normalize(cross(b.xyz, c.xyz)))));
          else if (a.w == 2.0) left *= vec3(0.9, 0.93, 0.92);
          else if (a.w == 3.0) left *= 1.0 - c.w;
        }
      }
    } else {
      uvec4 a = texelFetch(nodes, at(node * 2u), 0);
      uvec4 b = texelFetch(nodes, at(node * 2u + 1u), 0);
      bool ha = enter(a, r, far) >= 0.0;
      bool hb = enter(b, r, far) >= 0.0;
      if (ha && hb) stack[top++] = b.w;
      if (ha || hb) {
        node = ha ? a.w : b.w;
        continue;
      }
    }
    if (top == 0) break;
    node = stack[--top];
  }
  return left;
}

// ── 창밖 ──
/** 미리 그려 둔 풍경: 가로 = 창 정면에서 잰 방위각, 세로 = 고도 */
vec3 skyAt(vec3 d) {
  float az = atan(d.z * skyFront.x - d.x * skyFront.y, dot(d.xz, skyFront));
  float el = asin(clamp(d.y, -1.0, 1.0));
  return textureLod(skyMap, vec2(az * skyScale.x + 0.5, (el - skyScale.z) * skyScale.y), 0.0).rgb;
}

/** 광원의 밝기. 창은 올려다보면 하늘, 내려다보면 땅과 건물에 되튄 빛 */
vec3 glowOf(int i, vec3 d) {
  vec3 color = lamp(i, 1).rgb * lampGain;
  return i < windowCount ? color * mix(groundTint, vec3(1.0), smoothstep(-0.3, 0.3, d.y)) : color;
}

/**
 * 광원 하나가 이 자리를 얼마나 밝힐지 어림한 값 (가려졌는지는 모름). 이 비율대로 골라 봐야
 * 매입등이 여러 개인 밤에 멀리 있는 등을 헛되이 고르지 않음. 빛이 닿을 수 있으면 0 이 되지 않게 함
 */
float weigh(int i, vec3 x, vec3 n) {
  vec4 c = lamp(i, 0);
  vec4 u = lamp(i, 2);
  vec4 v = lamp(i, 3);
  vec3 q = c.xyz - x;
  bool ball = c.w > ${LIGHT.disc}.5;
  float room = ball ? 0.01 : 0.25 * v.w;
  float inv = inversesqrt(dot(q, q) + room);
  float face = ball ? 0.25 : -dot(q, cross(u.xyz, v.xyz)) * inv / v.w;
  return face <= 0.0 ? 0.0 : u.w * max(face, 0.05) * clamp(dot(n, q) * inv + sqrt(room) * inv, 0.03, 1.0) * inv * inv;
}

/**
 * 한 점에서 올려다본 네모난 광원 (Ureña 2013, 입체각을 고르게 뽑는 방법).
 * 면적으로 뽑으면 창틀처럼 광원 바로 옆에서 값이 튀지만, 보이는 넓이로 뽑으면 어디서나 잔잔하다.
 */
struct Quad { vec3 x; vec3 y; vec3 z; float z0; vec4 e; vec4 q; float k; float size; };

Quad seen(vec3 from, vec3 c, vec3 u, vec3 v) {
  Quad s;
  float lu = length(u);
  float lv = length(v);
  s.x = u / lu;
  s.y = v / lv;
  s.z = cross(s.x, s.y);
  vec3 d = c - from;
  s.z0 = dot(d, s.z);
  float x = dot(d, s.x);
  float y = dot(d, s.y);
  s.e = vec4(x - 0.5 * lu, x + 0.5 * lu, y - 0.5 * lv, y + 0.5 * lv);
  s.q = s.e / sqrt(s.z0 * s.z0 + s.e * s.e);
  vec4 g = acos(clamp(vec4(s.q.z * s.q.y, -s.q.y * s.q.w, s.q.x * s.q.w, -s.q.x * s.q.z), -1.0, 1.0));
  s.k = 2.0 * PI - g.z - g.w;
  s.size = max(g.x + g.y - s.k, 1e-6);
  return s;
}

/** 광원 위의 점 (보는 점 기준) */
vec3 pickOn(Quad s, vec2 r) {
  float a = r.x * s.size + s.k;
  float f = (-cos(a) * s.q.z - s.q.w) / sin(a);
  float c = clamp((f > 0.0 ? 1.0 : -1.0) / sqrt(f * f + s.q.z * s.q.z), -1.0, 1.0);
  float x = clamp(c * abs(s.z0) / sqrt(max(1.0 - c * c, 1e-9)), s.e.x, s.e.y);
  float w = sqrt(x * x + s.z0 * s.z0);
  float h0 = s.e.z / sqrt(w * w + s.e.z * s.e.z);
  float h1 = s.e.w / sqrt(w * w + s.e.w * s.e.w);
  float h = mix(h0, h1, r.y);
  float y = clamp(h * w / sqrt(max(1.0 - h * h, 1e-9)), s.e.z, s.e.w);
  return s.x * x + s.y * y + s.z * s.z0;
}

// ── 겉면 ──
vec3 sN, sV, sBase, sF0;
float sAlpha, sF90, sSpec, sSheen, sSheenA;
vec3 sSheenColor;

/** 반사하는 빛 × cos, 그리고 그 방향을 고를 확률 */
vec3 reflectance(vec3 l, out float pdf) {
  float nl = dot(sN, l);
  float nv = max(dot(sN, sV), 1e-3);
  pdf = 0.0;
  if (nl <= 0.0) return vec3(0.0);
  vec3 h = normalize(sV + l);
  float nh = clamp(dot(sN, h), 0.0, 1.0);
  float vh = clamp(dot(sV, h), 0.0, 1.0);
  float a2 = sAlpha * sAlpha;
  float k = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * k * k);
  float gv = nv + sqrt(a2 + (1.0 - a2) * nv * nv);
  float gl = nl + sqrt(a2 + (1.0 - a2) * nl * nl);
  vec3 F = sF0 + (sF90 - sF0) * pow5(1.0 - vh);
  pdf = mix(nl / PI, D / (2.0 * gv), sSpec);
  vec3 f = sBase * (1.0 - F) * (nl / PI) + F * (D / (gv * gl) * nl);
  if (sSheen > 0.0) {
    // 천의 보풀 빛 (Charlie 분포 + Neubelt 가림)
    float inv = 1.0 / sSheenA;
    float s2 = max(1.0 - nh * nh, 0.0078125);
    f += sSheenColor * (sSheen * nl * (2.0 + inv) * pow(s2, inv * 0.5) / (2.0 * PI) / (4.0 * (nl + nv - nl * nv)));
  }
  return f;
}

/** 다음 방향 고르기 */
vec3 scatter(vec4 r) {
  mat3 frame = basis(sN);
  if (r.z >= sSpec) {
    float a = 2.0 * PI * r.x;
    float s = sqrt(r.y);
    return frame * vec3(s * cos(a), s * sin(a), sqrt(max(0.0, 1.0 - r.y)));
  }
  // 눈에 보이는 미세면만 고름 (구면 캡 방식)
  vec3 v = sV * frame;
  vec3 w = normalize(vec3(v.xy * sAlpha, v.z));
  float a = 2.0 * PI * r.x;
  float z = (1.0 - r.y) * (1.0 + w.z) - w.z;
  float s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
  vec3 h = vec3(s * cos(a), s * sin(a), z) + w;
  h = frame * normalize(vec3(h.xy * sAlpha, h.z));
  return reflect(-sV, h);
}

vec2 octWrap(vec2 v) { return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec3 unpackNormal(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) n.xy = octWrap(n.xy);
  return normalize(n);
}

/** 무늬 읽기. 번호 100 부터는 큰 무늬 묶음 */
vec4 readMap(float id, vec2 uv, float lod) {
  return id < 99.5 ? textureLod(smallMaps, vec3(uv, id), lod) : textureLod(largeMaps, vec3(uv, id - 100.0), lod + 1.0);
}

float tent(float x) { return x < 0.5 ? sqrt(2.0 * x) - 1.0 : 1.0 - sqrt(2.0 - 2.0 * x); }

void main() {

  // 카메라 광선 (화소 안에서 조금씩 흔들어 가장자리를 매끈하게)
  vec2 jitter = rnd(2).xy;
  vec2 ndc = (vUv + 0.75 * vec2(tent(jitter.x), tent(jitter.y)) / resolution) * 2.0 - 1.0;
  vec4 start = cameraWorldMatrix * (invProjectionMatrix * vec4(ndc, -1.0, 1.0));
  vec3 o = start.xyz / start.w;
  vec3 d = normalize(mat3(cameraWorldMatrix) * (invProjectionMatrix * vec4(ndc, 0.0, 1.0)).xyz);

  ${guide ? 'vec3 eyeDir = d; vec3 gBase = vec3(0.0); vec3 gSky = vec3(0.0); vec3 gNormal = vec3(0.0); float gFar = 50.0;' : ''}
  vec3 light = vec3(0.0);
  vec3 carry = vec3(1.0);
  // 눈에서 거울·유리만 지나온 길인지 (광원과 창밖이 그대로 보임)
  bool eye = true;
  vec3 from = o;
  vec3 fromN = vec3(0.0);
  float chance = 0.0;
  float share = 1.0;
  float spread = pixelAngle;
  float walked = 0.0;
  int depth = 0;

  for (int step = 0; step < maxSteps; step++) {
    rowNow = step + 1;
    vec3 hit;
    uint id = nearest(o, d, hit);

    // 되튄 빛이 창·간접등에 바로 닿은 경우. 광원을 직접 고르는 방법과 겹치므로 확률에 맞춰 나눠 담음
    if (!eye) {
      for (int i = 0; i < areaCount; i++) {
        vec4 c = lamp(i, 0);
        vec4 u = lamp(i, 2);
        vec4 v = lamp(i, 3);
        vec3 n = cross(u.xyz, v.xyz) / v.w;
        float facing = -dot(d, n);
        if (facing <= 1e-4) continue;
        float t = dot(o - c.xyz, n) / facing;
        if (t <= 0.0 || t >= hit.x) continue;
        vec3 q = o + d * t - c.xyz;
        if (abs(dot(q, u.xyz)) > 0.5 * dot(u.xyz, u.xyz) || abs(dot(q, v.xyz)) > 0.5 * dot(v.xyz, v.xyz)) continue;
        float other = share * weigh(i, from, fromN) / seen(from, c.xyz, u.xyz, v.xyz).size;
        vec3 add = carry * glowOf(i, d) * (chance * chance / (chance * chance + other * other));
        light += add * min(1.0, fireLimit / max(maxOf(add), 1e-4));
      }
    }
    if (id == NONE) {
      ${guide ? 'gSky = carry * skyAt(d);' : 'if (eye) light += carry * skyAt(d);'}
      STOP;
    }

    vec4 t0 = texelFetch(tris, at(id * 3u), 0);
    vec4 t1 = texelFetch(tris, at(id * 3u + 1u), 0);
    vec4 t2 = texelFetch(tris, at(id * 3u + 2u), 0);
    vec3 p = t0.xyz + t1.xyz * hit.y + t2.xyz * hit.z;
    vec3 ng = cross(t1.xyz, t2.xyz);
    float size = length(ng);
    ng /= size;
    bool front = dot(ng, d) < 0.0;
    if (!front) ng = -ng;
    walked += hit.x;
    int kind = int(t0.w);
    vec4 dice = rnd(1);

    // 얇은 판유리: 비스듬할수록 더 비치고, 나머지는 꺾이지 않고 그대로 지나감.
    // 이미 되튄 빛은 유리에 또 비치는 몫이 아주 작은 대신 흰 점으로 튀므로 지나가는 몫만 셈
    if (kind == ${KIND.pane}) {
      float f = paneFresnel(abs(dot(d, ng)));
      float some = ${guide ? '0.0' : 'eye ? max(f, 0.15) : 0.0'};
      if (dice.w < some) {
        carry *= f / some;
        d = reflect(d, ng);
        o = p + ng * EPS;
      } else {
        carry *= (1.0 - f) / (1.0 - some);
        o = p - ng * EPS;
      }
      continue;
    }

    int m = int(t1.w);
    vec4 m0 = texelFetch(mats, ivec2(0, m), 0);
    if (kind == ${KIND.mirror}) {
      carry *= m0.rgb;
      d = reflect(d, ng);
      o = p + ng * EPS;
      chance = 1e6;
      continue;
    }

    vec4 v0 = texelFetch(verts, at(id * 3u), 0);
    vec4 v1 = texelFetch(verts, at(id * 3u + 1u), 0);
    vec4 v2 = texelFetch(verts, at(id * 3u + 2u), 0);
    vec3 n = normalize(unpackNormal(v0.xy) * (1.0 - hit.y - hit.z) + unpackNormal(v1.xy) * hit.y + unpackNormal(v2.xy) * hit.z);
    if (dot(n, ng) < 0.0) n = -n;

    // 모루유리: 골마다 휜 면에서 꺾여 뒤가 세로로 일그러져 보임
    if (kind == ${KIND.fluted}) {
      float eta = front ? 1.0 / 1.5 : 1.5;
      float c = clamp(-dot(d, n), 0.0, 1.0);
      vec3 through = refract(d, n, eta);
      float f = 0.04 + 0.96 * pow5(1.0 - (front ? c : sqrt(max(0.0, 1.0 - eta * eta * (1.0 - c * c)))));
      if (dot(through, through) < 0.5${guide ? '' : ' || dice.w < f'}) {
        d = reflect(d, n);
        o = p + ng * EPS;
      } else {
        d = through;
        o = p - ng * EPS;
        carry *= vec3(0.95, 0.975, 0.965);
      }
      continue;
    }

    // 비치는 천: 올 사이로 그대로 지나가거나, 뒤로 퍼져 나가거나, 앞으로 되튐
    bool cloth = kind == ${KIND.cloth};
    if (cloth) {
      vec4 more = rnd(2);
      if (more.x > t2.w) {
        o = p - ng * EPS;
        continue;
      }
      if (more.z < ${CLOTH_THROUGH}) {
        ng = -ng;
        n = -n;
        // 창밖 풍경은 광원 세기(lampGain)를 곱하지 않고 보여 주므로, 눈에 바로 보이는 커튼 너머의 빛도 그만큼 되돌림
        if (eye) carry *= pow(lampGain, vec3(-0.7));
      }
    }

    vec4 m1 = texelFetch(mats, ivec2(1, m), 0);
    vec4 m2 = texelFetch(mats, ivec2(2, m), 0);
    vec4 m3 = texelFetch(mats, ivec2(3, m), 0);

    // 무늬: 멀리 있거나 되튄 빛으로 볼수록 흐린 단계로 읽어 잡음과 메모리 읽기를 줄임
    vec2 uv = v0.zw * (1.0 - hit.y - hit.z) + v1.zw * hit.y + v2.zw * hit.z;
    vec2 d1 = v1.zw - v0.zw;
    vec2 d2 = v2.zw - v0.zw;
    float turn = d1.x * d2.y - d2.x * d1.y;
    float lod = 0.5 * log2(max(abs(turn), 1e-12) / size) + 9.0 + log2(max(walked * spread, 1e-6) / max(abs(dot(d, ng)), 0.2));
    vec3 base = m0.rgb;
    if (m2.x >= 0.0) {
      vec3 c = readMap(m2.x, uv, lod).rgb;
      base *= c * c;
    }
    float rough = m0.w;
    if (m2.z >= 0.0) rough *= readMap(m2.z, uv, lod).g;
    if (m2.y >= 0.0 && abs(turn) > 1e-12) {
      vec3 b = readMap(m2.y, uv, lod).xyz * 2.0 - 1.0;
      vec3 tx = (t1.xyz * d2.y - t2.xyz * d1.y) / turn;
      vec3 ty = (t2.xyz * d1.x - t1.xyz * d2.x) / turn;
      float s = 1.0 / sqrt(max(dot(tx, tx), dot(ty, ty)));
      n = normalize((tx * b.x + ty * b.y) * (s * m3.x) + n * b.z);
    }
    vec3 emit = m1.rgb;
    ${guide ? GUIDE_END : SHADE}
  }
  ${
    guide
      ? `outBase = vec4(gBase, 1.0) * opacity;
  outNormal = vec4(gNormal, 1.0) * opacity;
  outPlace = vec4(start.xyz / start.w + eyeDir * gFar, 1.0) * opacity;
  outSky = vec4(gSky, 1.0) * opacity;`
      : `// 숫자가 아닌 값(NaN·무한대)은 한 번만 섞여도 그 화소가 끝까지 망가짐. isnan() 은 컴파일러가 지워 버릴 수 있어 비트로 확인
  if (any(equal(floatBitsToUint(light) & 0x7f800000u, uvec3(0x7f800000u)))) light = vec3(0.0);
  gl_FragColor = vec4(light, opacity);`
  }
}
`;

export const TRACE_SHADER = build(false);
export const GUIDE_SHADER = build(true);
