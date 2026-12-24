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
 * 실내뷰의 바닥 반사광(SceneLighting 의 첫 번째 점광원)은 넓게 퍼진 빛이라 유리·가구에 동그란 하이라이트가 맺히면 어색하다.
 * 도달 거리를 이 값 이상으로 준 점광원은 확산광만 계산 (반사 계산을 건너뛰어 더 가벼움)
 */
export const DIFFUSE_ONLY = 60;
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\([\s\S]*?)(if \( directLight\.visible \) RE_Direct\( directLight,[^;]*;)/,
  `$1if ( pointLight.distance >= ${DIFFUSE_ONLY.toFixed(1)} ) reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor );
		else $2`,
);

/**
 * 2. 부드러운 그림자 필터: 몇 군데만 먼저 보고 모두 밝거나 모두 그늘이면 끝냄. 경계에서만 전체 표본을 계산.
 * 밉맵이 없는 그림자 맵이라 textureLod 로 읽어도 값이 같고, 그래야 GPU 가 분기를 실제로 건너뛴다.
 */
const SUN_FILTER = /* glsl */ `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
  #define TAP( x, y ) texture2DCompare( shadowMap, uv + vec2( x, y ) * texelSize, shadowCoord.z )
  vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
  vec2 uv = shadowCoord.xy;
  vec2 f = fract( uv * shadowMapSize + 0.5 );
  uv -= f * texelSize;
  float c0 = TAP( -1.0, -1.0 );
  float c1 = TAP( 2.0, -1.0 );
  float c2 = TAP( -1.0, 2.0 );
  float c3 = TAP( 2.0, 2.0 );
  float m0 = TAP( 0.0, 0.0 );
  float m1 = TAP( 1.0, 1.0 );
  float probe = c0 + c1 + c2 + c3 + m0 + m1;
  shadow = probe / 6.0;
  if ( probe > 0.5 && probe < 5.5 ) {
    shadow = (
      m0 + m1 + TAP( 1.0, 0.0 ) + TAP( 0.0, 1.0 ) +
      mix( TAP( -1.0, 0.0 ), TAP( 2.0, 0.0 ), f.x ) +
      mix( TAP( -1.0, 1.0 ), TAP( 2.0, 1.0 ), f.x ) +
      mix( TAP( 0.0, -1.0 ), TAP( 0.0, 2.0 ), f.y ) +
      mix( TAP( 1.0, -1.0 ), TAP( 1.0, 2.0 ), f.y ) +
      mix( mix( c0, c1, f.x ), mix( c2, c3, f.x ), f.y )
    ) / 9.0;
  }
  #undef TAP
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

/** 3. 거의 무광인 면(벽·패브릭)에 비친 창은 확산광과 모양이 같으므로 창 면광원을 한 번만 계산 */
ShaderChunk.lights_physical_pars_fragment = ShaderChunk.lights_physical_pars_fragment.replace(
  /reflectedLight\.directSpecular \+= lightColor \* fresnel \* (LTC_Evaluate\( normal, viewDir, position, mInv, rectCoords \));\s*reflectedLight\.directDiffuse \+= lightColor \* material\.diffuseColor \* (LTC_Evaluate\( normal, viewDir, position, mat3\( 1\.0 \), rectCoords \));/,
  `vec3 spread = $2;
  vec3 glint = spread;
  if ( roughness < 0.85 ) glint = $1;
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
