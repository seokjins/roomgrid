import { Color, CustomBlending, DataTexture, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, SRGBColorSpace, Vector2, type Texture } from 'three';
import {
  bathFloorTexture,
  bathWallTexture,
  beddingTexture,
  brushedTexture,
  createPbrMaps,
  createTexture,
  disposePbrMaps,
  fabricTexture,
  lacquerTexture,
  mirrorTexture,
  plasterTexture,
  screenTexture,
  tvScreenTexture,
  veneerTexture,
  type PbrMaps,
} from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';

/**
 * 가구·소품이 함께 쓰는 재질 캐시.
 * 같은 종류·색이면 하나의 재질을 공유해 셰이더 전환과 메모리를 줄인다.
 * 원목·패브릭·금속은 색 + 노멀 + 거칠기 3종 세트를 쓴다.
 * RBox·SoftBox 는 UV가 미터 단위이므로 텍스처 반복 = 1 / 타일 크기(m).
 *
 * 텍스처 구성이나 양면 여부가 다르면 셰이더도 따로 컴파일되어 첫 로딩이 길어진다.
 * 그래서 조명을 받는 재질은 ① 단색 ② 3종 세트 ③ 양면 + 발광맵 ④ 유리 ⑤ 천(3종 세트 + 가장자리 광택) ⑥ 커튼, 여섯 가지 구성 안에서만 만든다.
 * (예외 셋: 템바보드 루버는 ②를 InstancedMesh 용으로 바꾼 것, 바닥은 ②에 반사 세기를 더한 것과 코팅막까지 더한 것. ShaderWarmup 이 미리 준비함)
 */

const cache = new Map<string, MeshStandardMaterial>();
const texCache = new Map<string, Texture>();
const pbrCache = new Map<string, PbrMaps>();

/** 컬러 피커로 색을 계속 바꿔도 재질이 끝없이 쌓이지 않도록 최근에 쓴 것만 남김 */
const MAX_MATERIALS = 200;

function memo<T extends MeshStandardMaterial>(key: string, make: () => T): T {
  const hit = cache.get(key);
  const m = (hit as T | undefined) ?? make();
  // 다시 쓴 재질을 맨 뒤로 옮겨 가장 오래 안 쓴 것부터 버림
  if (hit) cache.delete(key);
  cache.set(key, m);
  if (cache.size > MAX_MATERIALS) {
    const [oldest] = cache.keys();
    cache.get(oldest)?.dispose();
    cache.delete(oldest);
  }
  return m;
}

function tex(key: string, make: () => Texture): Texture {
  const hit = texCache.get(key);
  if (hit) return hit;
  const t = make();
  texCache.set(key, t);
  return t;
}

function pbr(key: string, make: () => PbrMaps): PbrMaps {
  const hit = pbrCache.get(key);
  if (hit) return hit;
  const m = make();
  pbrCache.set(key, m);
  return m;
}

/**
 * 3D 화면이 사라질 때 GPU 메모리(텍스처·셰이더)를 모두 해제.
 * 캐시 객체는 남겨 두므로 3D 화면이 다시 나타나면 Three.js 가 자동으로 다시 올린다.
 */
export function disposeSharedMaterials() {
  cache.forEach((m) => m.dispose());
  texCache.forEach((t) => t.dispose());
  pbrCache.forEach(disposePbrMaps);
}

const veneer = (vertical: boolean) =>
  pbr(`veneer-${vertical}`, () => {
    const s = veneerTexture();
    return createPbrMaps(s, 1 / s.tileW, 1 / s.tileH, vertical ? Math.PI / 2 : 0);
  });

/** 원목(무늬목): 무광 마감 + 결을 따라 은은한 반광 */
export const woodMat = (color: string, vertical = false) =>
  memo(`wood-${color}-${vertical}`, () => new MeshStandardMaterial({ color, ...veneer(vertical), normalScale: new Vector2(0.6, 0.6), roughness: 1 }));

/** 오크·월넛처럼 나무로 보이는 색인지 */
function isWoodTone(color: string) {
  const { h, s, l } = new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return h > 17 / 360 && h < 45 / 360 && s > 0.25 && l < 0.75;
}

export const lacquerMaps = () => pbr('lacquer', () => createPbrMaps(lacquerTexture()));

/** 도장·LPM 가구의 반무광 겉면: 거칠기 0.6~0.75 사이에서 자리마다 조금씩 다름 (맵 0.8~1.0 × 0.74) */
const lacquerMat = (color: string) =>
  memo(`lacquer-${color}`, () => new MeshStandardMaterial({ color, ...lacquerMaps(), roughness: 0.74, metalness: 0.01 }));

/** 도장 가구(옷장·화장대·액자): 나무 색을 고르면 나뭇결을 살린 무늬목으로, 그 밖의 색은 반무광 도장면으로 */
export const boardMat = (color: string, vertical = false) => (isWoodTone(color) ? woodMat(color, vertical) : lacquerMat(color));

/** 실내뷰 천장판의 고운 엠보싱 (재질은 Ceiling 이 만듦) */
export const plasterMaps = () => pbr('plaster', () => createPbrMaps(plasterTexture()));

/** 천: 직조 요철 + 비스듬히 볼 때 가장자리에 도는 부드러운 보풀 빛(sheen) */
const clothMat = (key: string, color: string, maps: () => PbrMaps, sheen: number) =>
  memo(
    `${key}-${color}`,
    () => new MeshPhysicalMaterial({ color, ...maps(), roughness: 1, specularIntensity: 0.5, sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.45) }),
  );

/** 패브릭(의자·쿠션·헤드보드): 촘촘한 직조 요철 */
export const fabricMat = (color: string) => clothMat('fabric', color, () => pbr('fabric', () => createPbrMaps(fabricTexture())), 0.5);

/** 침구(이불·베개·매트리스): 면 직조 + 완만한 구김 */
export const beddingMat = (color: string) => clothMat('bedding', color, () => pbr('bedding', () => createPbrMaps(beddingTexture())), 0.32);

/** 브러시드 메탈: 손잡이·의자 다리·스탠드 */
export const metalMat = (color = '#c9ccd1') =>
  memo(`metal-${color}`, () => new MeshStandardMaterial({ color, ...pbr('brushed', () => createPbrMaps(brushedTexture())), metalness: 0.9, roughness: 1 }));

/** 도장 강판(냉장고·트롤리): 헤어라인이 옅게 비치는 매트 메탈 */
export const steelMat = (color: string) =>
  memo(
    `steel-${color}`,
    () => new MeshStandardMaterial({ color, ...pbr('brushed', () => createPbrMaps(brushedTexture())), normalScale: new Vector2(0.35, 0.35), metalness: 0.25, roughness: 0.85 }),
  );

/**
 * 거울면: 환경맵이 은은하게 비치고, 방이 비친 듯한 옅은 명암이 깔림.
 * 방을 한 번 더 그리는 진짜 반사는 태블릿에 무거워 쓰지 않는다. 무늬는 거울 가운데(UV 0,0)가 그림 가운데에 오게 맞춤
 */
export const mirrorMat = () =>
  memo('mirror', () => {
    const map = tex('mirror', () => {
      const t = createTexture(mirrorTexture(), 1, 0.5);
      t.offset.set(0.5, 0.5);
      return t;
    });
    return new MeshStandardMaterial({ map, normalMap: flatMap(), roughnessMap: blankMap(), metalness: 0.55, roughness: 0.1, userData: { trace: 'mirror' satisfies TraceTag } });
  });

/** 반광 금속(잠금장치·경첩) */
export const chromeMat = () => memo('chrome', () => new MeshStandardMaterial({ color: '#d7d9dd', metalness: 0.85, roughness: 0.22 }));

/** 도장면(옷장 문·몰딩·창틀): 은은한 반광 */
export const paintMat = (color: string, roughness = 0.55) =>
  memo(`paint-${color}-${roughness}`, () => new MeshStandardMaterial({ color, roughness }));

/** 플라스틱(노트북·마우스·바퀴) */
export const plasticMat = (color: string, roughness = 0.4) =>
  memo(`plastic-${color}-${roughness}`, () => new MeshStandardMaterial({ color, roughness, metalness: 0.05 }));

/** 도자기(머그·화분) */
export const ceramicMat = (color: string) =>
  memo(`ceramic-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.32 }));

/** 욕실 타일: 화장실이 있는 방에서만 만들어 벽마다 나눠 쓰고, 화장실이 사라지면 disposeBathTiles 로 내림 */
export const bathWallMat = () => memo('bath-wall', () => new MeshStandardMaterial({ ...pbr('bath-wall', () => createPbrMaps(bathWallTexture())), roughness: 1 }));
/** wet = 샤워 자리: 같은 타일을 조금 짙게 */
export const bathFloorMat = (wet = false) =>
  memo(wet ? 'bath-floor-wet' : 'bath-floor', () => new MeshStandardMaterial({ ...pbr('bath-floor', () => createPbrMaps(bathFloorTexture())), color: wet ? '#d9dee2' : '#ffffff', roughness: 1 }));

/** 화장실을 지우면 타일 텍스처를 GPU 메모리에서 해제. 다시 놓으면 three.js 가 자동으로 다시 올림 */
export function disposeBathTiles() {
  for (const key of ['bath-wall', 'bath-floor', 'bath-floor-wet']) cache.get(key)?.dispose();
  for (const key of ['bath-wall', 'bath-floor']) {
    const maps = pbrCache.get(key);
    if (maps) disposePbrMaps(maps);
  }
}

const onePixel = (key: string, r: number, g: number, b: number) =>
  tex(key, () => {
    const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  });

/** 1×1 흰색 발광맵. 빛나지 않는 양면 재질도 조명 갓과 같은 셰이더(구성 ③)를 쓰게 함 */
export const blankMap = () => onePixel('blank', 255, 255, 255);

/** 1×1 평평한 노멀맵. 요철이 없는 면도 결이 있는 재질과 같은 셰이더(구성 ②)를 쓰게 함 */
const flatMap = () => onePixel('flat', 128, 128, 255);

/** 양면으로 보이는 얇은 판(잎사귀·금속 갓) */
const sheetMat = (key: string, color: string, roughness: number, metalness = 0) =>
  memo(`${key}-${color}`, () => new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide, emissiveMap: blankMap() }));

/** 잎사귀: 약간의 광택 */
export const leafMat = (color: string) => sheetMat('leaf', color, 0.55);

/** 데스크 조명의 금속 갓 */
export const lampConeMat = (color: string) => sheetMat('cone', color, 0.35, 0.6);

/**
 * 창유리: 투명하지만 환경맵이 은은하게 비치는 코팅 유리. 반사의 세기는 시간에 따라 바뀌므로 창(WindowUnit)이 직접 정함.
 * soft = 후처리 없이 그리는 실내뷰: 반사가 이미 화면 밝기로 바뀐 색 위에 더해져 하늘이 하얗게 날아가므로 아주 옅게
 */
export const windowGlassMat = (soft: boolean) => memo(`glass-window${soft ? '-soft' : ''}`, () => clearGlass('#10202c', soft ? 0.07 : 1, 0.1));

/** 액자 앞 유리: 색 없이, 그림이 묻히지 않을 만큼 옅고 부드러운 반사만 */
export const artGlassMat = () => memo('glass-art', () => clearGlass('#000000', 0.045, 0.02, 0.1));

/**
 * 모루유리: 뒤가 뿌옇게 비치는 옅은 청록빛. 골마다 맺히는 세로 반사는 형상(Partitions)이 만듦.
 * 창 바로 앞에 세워도 새하얗게 날아가지 않도록 유리 자체 색은 어둡게, 반사는 약하고 넓게 잡음
 */
export const flutedGlassMat = () => memo('glass-fluted', () => clearGlass('#4f5856', 0.22, 0.52, 0.26, 'fluted'));

/** 슬라이딩 중문의 반투명 유리: 모루유리보다 뽀얗고 짙어, 뒤가 형태만 비침 */
export const milkyGlassMat = () => memo('glass-milky', () => clearGlass('#8d9694', 0.2, 0.78, 0.36, 'fluted'));

const clearGlass = (color: string, specularIntensity: number, opacity: number, roughness = 0.04, trace: TraceTag = 'pane') =>
  new MeshPhysicalMaterial({
    // 면 자체는 거의 투명한 어두운 색, 반사는 투명도와 상관없이 그대로 더함 → 창밖이 뿌옇게 뜨지 않음
    color,
    roughness,
    metalness: 0,
    // 앞뒤 두 장의 유리 반사를 합친 세기 (코팅층을 따로 계산하지 않아 셰이더가 가벼움)
    ior: 1.89,
    specularIntensity,
    transparent: true,
    opacity,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    depthWrite: false,
    userData: { trace },
  });

/** 틈새·홈의 짙은 그늘 (문짝 사이, 서랍 틈, 걸레받이 턱) */
export const gapMat = () => memo('gap', () => new MeshStandardMaterial({ color: '#1d1a17', roughness: 1 }));

/** 노트북·모니터 화면: 은은한 발광 + 얇은 유리 코팅의 약한 반사 */
const displayMat = (key: string, make: typeof screenTexture) =>
  memo(key, () => {
    const map = tex(key, () => createTexture(make()));
    return new MeshStandardMaterial({ color: '#111827', emissive: new Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.78, roughness: 0.14, side: DoubleSide });
  });
export const screenMat = () => displayMat('screen', screenTexture);
/** 이동식 TV 화면: 글자·아이콘 없는 잔잔한 풍경 */
export const tvScreenMat = () => displayMat('tv-screen', tvScreenTexture);

/** 인쇄용지의 아주 옅은 결 (노멀 + 거칠기) */
export const paperMaps = () => {
  const { normalMap, roughnessMap } = pbr('fabric', () => createPbrMaps(fabricTexture()));
  return { normalMap, roughnessMap };
};

/** 그림자 전용: 화면에는 안 보이고 햇빛 그림자만 드리움 */
export const shadowOnlyMat = () =>
  memo('shadow-only', () => {
    const m = new MeshStandardMaterial();
    m.colorWrite = false;
    m.depthWrite = false;
    return m;
  });
