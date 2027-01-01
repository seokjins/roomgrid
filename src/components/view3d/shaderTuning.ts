import { ShaderChunk } from 'three';
import { ABOVE_SIZE } from '../../lib/roomLight';
import { SUN_SHADOW_GLSL } from './sunShadowGlsl';

/**
 * Three.js 기본 조명 셰이더에서 결과에 영향이 없는 계산을 건너뛴다. (내장 GPU 노트북·휴대폰의 프레임 확보)
 * 재질이 처음 컴파일되기 전에 한 번 적용되며, three 버전이 바뀌어 찾는 문장이 없으면 원래 셰이더를 그대로 쓴다.
 */

/**
 * 1. 꺼진 광원과 면의 뒤쪽에 있는 광원은 그림자·반사를 계산하지 않음.
 * 셰이더를 다시 컴파일하지 않으려고 광원 개수를 일정하게 두다 보니(낮의 스탠드, 밤의 태양)
 * 그대로 두면 꺼진 광원도 켜진 광원만큼 GPU 시간을 쓴다.
 */
const FACING = 'dot( nonPerturbedNormal, directLight.direction ) > 0.0 && dot( geometryNormal, directLight.direction ) > 0.0;';
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin
  .replace('getDirectionalLightInfo( directionalLight, directLight );', `$& directLight.visible = directionalLight.color != vec3( 0.0 ) && ${FACING}`)
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `$& directLight.visible = directLight.visible && ${FACING} directLight.color *= SKIM( directLight.direction );`)
  .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', `$& directLight.visible = directLight.visible && ${FACING} directLight.color *= SKIM( directLight.direction );`)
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

/**
 * 스탠드 불빛은 점이 아니라 갓 크기의 빛이므로 30cm 안쪽에서는 거리에 따라 치솟지 않게 함.
 * 갓 바로 옆의 벽과 상판이 하얗게 타지 않고 전구색이 살아 있는 채로 넓게 번진다.
 * 도달 거리를 두지 않은 점광원(전체뷰에서 방 위에 띄운 빛)도 같은 방법으로 셈
 */
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(
  'getPointLightInfo( pointLight, geometryPosition, directLight );',
  `$& if ( pointLight.distance < ${DIFFUSE_ONLY.toFixed(1)} ) {
			float away = distance( pointLight.position, geometryPosition );
			directLight.color *= pointLight.distance > 0.0 ? SOFT_SHADE( away ) : SOFT_ABOVE( away );
		}`,
);

/**
 * 벽지·원목·천처럼 결이 있는 면을 거의 나란히 스치는 등불은 부드럽게 줄임.
 * 요철의 한쪽 비탈에만 빛이 맺혀, 등 바로 옆에 선 내부 벽이 밤에 긁힌 듯한 빛줄로 덮이던 현상을 없앤다. 매끈한 면은 그대로다.
 */
const SKIM = `#ifdef USE_NORMALMAP_TANGENTSPACE
	#define SKIM( l ) smoothstep( 0.0, 0.25, dot( nonPerturbedNormal, l ) )
#else
	#define SKIM( l ) 1.0
#endif`;

ShaderChunk.lights_pars_begin = `${SKIM}
#define SOFT_PATCH( d ) ( ( d ) * ( d ) / ( ( d ) * ( d ) + 0.8 ) )
#define SOFT_SHADE( d ) ( ( d ) * ( d ) / ( ( d ) * ( d ) + 0.1 ) )
#define SOFT_ABOVE( d ) ( ( d ) * ( d ) / length( vec2( ( d ) * ( d ), ${(ABOVE_SIZE ** 2).toFixed(4)} ) ) )
${ShaderChunk.lights_pars_begin}`;

/**
 * 2. 햇빛 그림자: 화면 한 픽셀이 덮는 만큼을 고르게 읽는 필터(sunShadowGlsl)로 바꿔 창살 경계까지 또렷하게.
 * 픽셀이 덮는 크기는 분기 밖에서 재야 하므로 광원 계산에 들어가기 전에 구해 둔다.
 * receiveShadow 를 빠뜨린 작은 부품만 벽 안쪽에서도 햇빛에 빛나는 일(빛샘)이 없도록, 빛을 받는 재질은 모두 그림자를 받음.
 */
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace('float texture2DCompare(', `${SUN_SHADOW_GLSL}
	float texture2DCompare(`);
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin
  .replace(
    /DirectionalLightShadow directionalLightShadow;/,
    `$&
	vec3 sunDx = dFdx( vDirectionalShadowCoord[ 0 ].xyz );
	vec3 sunDy = dFdy( vDirectionalShadowCoord[ 0 ].xyz );`,
  )
  .replace(
    /\( directLight\.visible && receiveShadow \) \? getShadow\( (directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \]) \)/,
    'directLight.visible ? sunShadow( $1.xyz, sunDx, sunDy )',
  );

/**
 * 3. 창 면광원의 반사(글린트)는 마루·책상처럼 누운 면에만 계산.
 * 선 면(옷장 문)에 맺히던 크고 둥근 광택 얼룩이 사라지고, 그 면에는 반사 환경(environment.ts) 속 창이 은은하게 비친다.
 */
ShaderChunk.lights_physical_pars_fragment = ShaderChunk.lights_physical_pars_fragment.replace(
  /reflectedLight\.directSpecular \+= lightColor \* fresnel \* (LTC_Evaluate\( normal, viewDir, position, mInv, rectCoords \));\s*reflectedLight\.directDiffuse \+= lightColor \* material\.diffuseColor \* (LTC_Evaluate\( normal, viewDir, position, mat3\( 1\.0 \), rectCoords \));/,
  `vec3 spread = $2;
  vec3 glint = vec3( 0.0 );
  float lying = smoothstep( 0.55, 0.92, dot( normal, viewMatrix[ 1 ].xyz ) );
  if ( roughness < 0.85 && lying > 0.0 ) glint = lying * $1;
  // three 는 면광원에서 반사 세기(specularIntensity)를 빠뜨리므로 여기서 곱함
  reflectedLight.directSpecular += lightColor * fresnel * glint * material.specularF90;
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
		#endif
		#if defined( STANDARD ) && ! defined( PHYSICAL )
			radiance *= REFLECT( material.roughness );
		#endif`,
);

/**
 * 5. 재질별 반사 세기. three 는 장면의 환경맵을 쓰는 재질의 envMapIntensity 를 읽지 않고 scene.environmentIntensity 하나로 정하므로,
 * 재질의 거칠기에서 바로 구한다: 무광(천·원목)은 장면 세기 그대로, 매끈할수록(도장 → 금속 → 도기·유리판) 또렷하게.
 * 장면 세기에 곱해지므로 밤에 환경맵을 낮추면 반사도 함께 가라앉는다. (바닥재와 유리는 저마다 반사 세기를 따로 정함)
 */
ShaderChunk.lights_physical_pars_fragment = `#define REFLECT( r ) mix( 1.6, 1.0, smoothstep( 0.14, 0.6, r ) )
${ShaderChunk.lights_physical_pars_fragment}`;

/**
 * 6. 구워 둔 틈새 그늘(shade): 쿠션 사이, 이불의 골, 매트리스 밑처럼 빛이 덜 드는 자리를 형상의 꼭짓점에 적어 두고 겉색에 곱한다.
 * 0 = 트인 자리, 1 = 완전히 막힌 자리. 이 값이 없는 형상에는 WebGL 의 기본값 0 이 들어가므로 전과 똑같이 보인다.
 * 밝은 천은 틈 안에서도 빛이 여러 번 되튀므로 회색으로 덮지 않고 그 천의 색으로 짙어지게 함. 후처리(SSAO) 없이 깊이를 내는 데 쓰며, 셰이더 종류는 늘지 않는다.
 * 가장자리 다듬기(MSAA)를 켜면 면의 끝에서 값이 1 을 조금 넘게 읽히기도 한다. 음수의 거듭제곱은 그래픽 장치에 따라 숫자가 아닌 값이 되므로 0~1 로 묶음.
 */
ShaderChunk.color_pars_vertex += `
#ifdef STANDARD
	attribute float shade;
	varying float vShade;
#endif`;
ShaderChunk.color_vertex += `
#ifdef STANDARD
	vShade = shade;
#endif`;
ShaderChunk.color_pars_fragment += `
#ifdef STANDARD
	varying float vShade;
#endif`;
ShaderChunk.color_fragment += `
#ifdef STANDARD
	diffuseColor.rgb *= pow( vec3( saturate( 1.0 - vShade ) ), 1.0 - 0.5 * diffuseColor.rgb );
#endif`;
ShaderChunk.lights_physical_fragment = ShaderChunk.lights_physical_fragment.replace('material.sheenColor = sheenColor;', 'material.sheenColor = sheenColor * saturate( 1.0 - vShade );');
