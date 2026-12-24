/**
 * 햇빛 그림자를 읽는 셰이더. 화면의 재질(shaderTuning)과 재생 중 합성(dayBlend)이 똑같이 씀.
 *
 * 화면 한 픽셀이 그림자 맵에서 덮는 자리(dx, dy)를 구해 그 안을 고르게 읽으므로
 *  - 멀리 비스듬히 보이는 창살 그림자도 계단·지글거림 없이 한 픽셀 폭으로 또렷하고
 *  - 해가 조금씩 움직여도 경계가 칸 단위로 튀지 않고 미끄러진다. 픽셀마다 무작위로 돌려 찍지 않아 잡티도 없다.
 * 바닥·벽의 기울기만큼 비교하는 깊이를 맞춰(slope) 스스로 만든 줄무늬 그림자가 생기지 않게 한다.
 * 늘 2×2 칸을 함께 읽어, 바둑판처럼 거른 얇은 커튼(WindowTreatment3D)의 그림자가 고른 반그늘이 된다.
 *
 * radius = 가장 가까이서 볼 때의 경계 폭(칸). 음수면 그림자 맵 밖을 그늘로 봄(실내뷰: 창 구멍 말고는 해가 들지 않음).
 * 반복 횟수를 상수로 쓰면 컴파일러가 모두 펼쳐 셰이더 준비가 길어지므로, 실행 중에 정해지는 값으로 센다.
 */
const GROUPS = 8;

export const SUN_SHADOW_GLSL = /* glsl */ `
float sunCell( sampler2D map, vec2 cell, vec2 size, vec2 at, vec3 coord, vec2 slope ) {
  float d = unpackRGBAToDepth( texelFetch( map, ivec2( clamp( cell, vec2( 0.0 ), size - 1.0 ) ), 0 ) );
  return step( coord.z + dot( slope, cell + 0.5 - at ), d );
}
float sunBlock( sampler2D map, vec2 p, vec2 size, vec2 at, vec3 coord, vec2 slope ) {
  vec2 c = floor( p - 0.5 );
  return sunCell( map, c, size, at, coord, slope ) + sunCell( map, c + vec2( 1.0, 0.0 ), size, at, coord, slope )
    + sunCell( map, c + vec2( 0.0, 1.0 ), size, at, coord, slope ) + sunCell( map, c + 1.0, size, at, coord, slope );
}
/** 햇빛이 닿는 정도 0~1. coord = 그림자 맵 좌표, dx·dy = 화면에서 한 픽셀 옮길 때 coord 의 변화 */
float sunShadow( sampler2D map, vec2 size, float strength, float bias, float radius, vec3 coord, vec3 dx, vec3 dy ) {
  if ( strength <= 0.0 ) return 1.0;
  if ( coord.x <= 0.0 || coord.x >= 1.0 || coord.y <= 0.0 || coord.y >= 1.0 || coord.z >= 1.0 ) return radius < 0.0 ? 1.0 - strength : 1.0;
  vec2 at = coord.xy * size;
  vec2 a = dx.xy * size;
  vec2 b = dy.xy * size;
  float det = a.x * b.y - a.y * b.x;
  float steep = 24.0 * abs( bias );
  vec2 slope = abs( det ) > 1e-5 ? clamp( vec2( dx.z * b.y - dy.z * a.y, dy.z * a.x - dx.z * b.x ) / det, -steep, steep ) : vec2( 0.0 );
  coord.z += bias;
  // 픽셀이 덮는 평행사변형 + 경계 폭을 감싸는 타원
  float r = radius * radius;
  float xx = 0.3 * ( a.x * a.x + b.x * b.x ) + r;
  float xy = 0.3 * ( a.x * a.y + b.x * b.y );
  float yy = 0.3 * ( a.y * a.y + b.y * b.y ) + r;
  float u = sqrt( xx );
  float v = xy / u;
  float w = sqrt( max( yy - v * v, r * 0.25 ) );
  float lit = sunBlock( map, at, size, at, coord, slope );
  vec2 e = vec2( u, v ) * 0.9;
  vec2 f = vec2( 0.0, w * 0.9 );
  float probe = lit + sunCell( map, floor( at + e ), size, at, coord, slope ) + sunCell( map, floor( at - e ), size, at, coord, slope )
    + sunCell( map, floor( at + f ), size, at, coord, slope ) + sunCell( map, floor( at - f ), size, at, coord, slope );
  if ( probe < 0.5 ) return 1.0 - strength;
  if ( probe > 7.5 ) return 1.0;
  int groups = size.x > 1.0 ? ${GROUPS} : 1;
  for ( int i = 0; i < groups; i ++ ) {
    float turn = float( i ) * 2.3999632;
    vec2 p = vec2( cos( turn ), sin( turn ) ) * sqrt( ( float( i ) + 0.7 ) / ${GROUPS.toFixed(1)} );
    lit += sunBlock( map, at + vec2( u * p.x, v * p.x + w * p.y ), size, at, coord, slope );
  }
  return mix( 1.0, lit / ${((GROUPS + 1) * 4).toFixed(1)}, strength );
}`;
