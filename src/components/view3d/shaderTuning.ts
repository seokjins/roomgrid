import { ShaderChunk } from 'three';

/**
 * Three.js 기본 조명 셰이더에서 결과에 영향이 없는 계산을 건너뛴다. (내장 GPU 노트북·휴대폰의 프레임 확보)
 * 재질이 처음 컴파일되기 전에 한 번 적용되며, three 버전이 바뀌어 찾는 문장이 없으면 원래 셰이더를 그대로 쓴다.
 */

/**
 * 1. 꺼진 광원과 면의 뒤쪽에 있는 광원은 그림자·반사를 계산하지 않음.
 * 셰이더를 다시 컴파일하지 않으려고 광원 개수를 일정하게 두다 보니(낮의 스탠드, 밤의 태양)
 * 그대로 두면 꺼진 광원도 켜진 광원만큼 GPU 시간을 쓴다.
 */
const FACING = 'dot( geometryNormal, directLight.direction ) > 0.0;';
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin
  .replace('getDirectionalLightInfo( directionalLight, directLight );', `$& directLight.visible = directionalLight.color != vec3( 0.0 ) && ${FACING}`)
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `$& directLight.visible = directLight.visible && ${FACING}`)
  .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', `$& directLight.visible = directLight.visible && ${FACING}`)
  .replace(/RE_Direct\( directLight,/g, 'if ( directLight.visible ) $&')
  .replace('RE_Direct_RectArea( rectAreaLight,', 'if ( rectAreaLight.color != vec3( 0.0 ) ) $&');

/**
 * 벽·문짝처럼 선 면을 비스듬히 스치는 햇빛은 부드럽게 줄임.
 * 창살 사이로 샌 빛이 옷장 문에 사선 줄로 맺혀 문짝 경계에서 어긋나 보이던 현상을 없앤다.
 * 바닥처럼 누운 면과, 아침·저녁에 벽을 정면으로 비추는 햇빛은 그대로다.
 */
const GRAZING = /* glsl */ `if ( directLight.visible ) {
			float upright = 1.0 - abs( dot( nonPerturbedNormal, viewMatrix[ 1 ].xyz ) );
			directLight.color *= mix( 1.0, smoothstep( 0.32, 0.72, dot( nonPerturbedNormal, directLight.direction ) ), upright );
		}`;
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(/directLight\.visible = directionalLight\.color[^;]*;/, `$& ${GRAZING}`);

/**
 * 실내뷰의 바닥 반사광(SceneLighting 의 첫 번째 점광원)은 넓게 퍼진 빛이라 유리·가구에 동그란 하이라이트가 맺히면 어색하다.
 * 도달 거리를 이 값 이상으로 준 점광원은 확산광만 계산 (반사 계산을 건너뛰어 더 가벼움).
 * 한 점이 아니라 햇살이 닿은 바닥 한 조각에서 나오는 빛이므로, 가까운 가구에 둥근 얼룩이 생기지 않게 거리를 완만하게 셈
 */
export const DIFFUSE_ONLY = 60;
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\([\s\S]*?)(if \( directLight\.visible \) RE_Direct\( directLight,[^;]*;)/,
  `$1if ( pointLight.distance >= ${DIFFUSE_ONLY.toFixed(1)} ) reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor ) * SOFT_PATCH( distance( pointLight.position, geometryPosition ) );
		else $2`,
);

ShaderChunk.lights_pars_begin = `#define SOFT_PATCH( d ) ( ( d ) * ( d ) / ( ( d ) * ( d ) + 0.8 ) )
${ShaderChunk.lights_pars_begin}`;

/**
 * 2. 햇빛 그림자: 가린 물체에서 멀어질수록 경계가 부드럽게 번지는 반그림자(PCSS).
 * 의자 다리처럼 바닥에 붙은 그림자는 또렷하고, 창틀 그림자는 바닥에서 넓게 풀린다.
 * 먼저 몇 군데만 보고 모두 밝거나 모두 그늘이면 끝내므로 무거운 계산은 경계에서만 한다.
 * 표본을 픽셀마다 돌려 찍어(interleaved gradient noise) 계단 대신 고운 입자로 풀리게 한다.
 * 밉맵이 없는 그림자 맵이라 textureLod 로 읽어도 값이 같고, 그래야 GPU 가 분기를 실제로 건너뛴다.
 * 표본 수를 상수로 쓰면 컴파일러가 반복을 모두 펼쳐 첫 화면의 셰이더 준비가 몇 배로 늘어나므로, 실행 중에 정해지는 값으로 센다.
 */
const PROBES = 9;
const TAPS = 22;
const SUN_FILTER = /* glsl */ `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
  float texel = 1.0 / shadowMapSize.x;
  float reach = max( 4.0 * texel, shadowRadius * 0.34 );
  float turn = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float blocked = 0.0;
  float depthSum = 0.0;
  int probes = shadowMapSize.x > 1.0 ? ${PROBES} : 1;
  for ( int i = 0; i < probes; i ++ ) {
    float a = turn + float( i ) * 2.3999632;
    vec2 at = shadowCoord.xy + vec2( cos( a ), sin( a ) ) * reach * sqrt( float( i ) / ${(PROBES - 1).toFixed(1)} );
    float d = unpackRGBAToDepth( textureLod( shadowMap, at, 0.0 ) );
    if ( d < shadowCoord.z ) {
      blocked += 1.0;
      depthSum += d;
    }
  }
  shadow = blocked < 0.5 ? 1.0 : 0.0;
  if ( blocked > 0.5 && blocked < ${(PROBES - 0.5).toFixed(1)} ) {
    float blur = clamp( ( shadowCoord.z - depthSum / blocked ) * shadowRadius, 1.6 * texel, reach );
    int taps = shadowMapSize.x > 1.0 ? ${TAPS} : 1;
    for ( int i = 0; i < taps; i ++ ) {
      float a = turn + float( i ) * 2.3999632;
      vec2 at = shadowCoord.xy + vec2( cos( a ), sin( a ) ) * blur * sqrt( ( float( i ) + 0.5 ) / ${TAPS.toFixed(1)} );
      shadow += texture2DCompare( shadowMap, at, shadowCoord.z );
    }
    shadow /= ${TAPS.toFixed(1)};
  }
#elif defined( SHADOWMAP_TYPE_VSM )`;
const LAMP_FILTER = /* glsl */ `
  #define TAP( o ) texture2DCompare( shadowMap, cubeToUV( bd3D + o, texelSize.y ), dp )
  float probe = TAP( offset.yyy ) + TAP( offset.xxy ) + TAP( offset.xyx ) + TAP( offset.yxx ) + TAP( vec3( 0.0 ) );
  shadow = probe / 5.0;
  if ( probe > 0.5 && probe < 4.5 ) shadow = ( probe + TAP( offset.xyy ) + TAP( offset.yyx ) + TAP( offset.yxy ) + TAP( offset.xxx ) ) / 9.0;
  #undef TAP
#else`;
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment
  .replace('unpackRGBAToDepth( texture2D( depths, uv ) )', 'unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) )')
  .replace(/#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)[\s\S]*?#elif defined\( SHADOWMAP_TYPE_VSM \)/, SUN_FILTER)
  .replace(/(vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;)[\s\S]*?#else/, `$1${LAMP_FILTER}`);

/**
 * 3. 창 면광원의 반사(글린트)는 마루·책상처럼 누운 면에만 계산.
 * 선 면(옷장 문)에 맺히던 크고 둥근 광택 얼룩이 사라지고, 그 면에는 반사 환경(RoomProbe) 속 창이 은은하게 비친다.
 */
ShaderChunk.lights_physical_pars_fragment = ShaderChunk.lights_physical_pars_fragment.replace(
  /reflectedLight\.directSpecular \+= lightColor \* fresnel \* (LTC_Evaluate\( normal, viewDir, position, mInv, rectCoords \));\s*reflectedLight\.directDiffuse \+= lightColor \* material\.diffuseColor \* (LTC_Evaluate\( normal, viewDir, position, mat3\( 1\.0 \), rectCoords \));/,
  `vec3 spread = $2;
  vec3 glint = vec3( 0.0 );
  float lying = smoothstep( 0.55, 0.92, dot( normal, viewMatrix[ 1 ].xyz ) );
  if ( roughness < 0.85 && lying > 0.0 ) glint = lying * $1;
  reflectedLight.directSpecular += lightColor * fresnel * glint;
  reflectedLight.directDiffuse += lightColor * material.diffuseColor * spread;`,
);

/** 4. 같은 이유로 거의 무광인 면에 비친 주변 환경은 이미 구한 확산광으로 대신함 (환경맵을 읽는 횟수 3 → 1) */
ShaderChunk.lights_fragment_maps = ShaderChunk.lights_fragment_maps.replace(
  /radiance \+= getIBLRadiance\( geometryViewDir, geometryNormal, material\.roughness \);/,
  `#if defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
			if ( material.roughness >= 0.85 ) radiance += iblIrradiance * RECIPROCAL_PI;
			else $&
		#else
			$&
		#endif`,
);
