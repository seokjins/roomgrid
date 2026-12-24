import { Color, CustomBlending, DataTexture, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, SRGBColorSpace, Vector2, type Texture } from 'three';
import {
  beddingTexture,
  brushedTexture,
  createPbrMaps,
  createTexture,
  disposePbrMaps,
  fabricTexture,
  mirrorTexture,
  posterTexture,
  screenTexture,
  veneerTexture,
  type PbrMaps,
} from '../../lib/textures';

/**
 * 가구·소품이 함께 쓰는 재질 캐시.
 * 같은 종류·색이면 하나의 재질을 공유해 셰이더 전환과 메모리를 줄인다.
 * 원목·패브릭·금속은 색 + 노멀 + 거칠기 3종 세트를 쓴다.
 * RBox·SoftBox 는 UV가 미터 단위이므로 텍스처 반복 = 1 / 타일 크기(m).
 *
 * 텍스처 구성이나 양면 여부가 다르면 셰이더도 따로 컴파일되어 첫 로딩이 길어진다.
 * 그래서 조명을 받는 재질은 ① 단색 ② 3종 세트 ③ 양면 + 발광맵 ④ 유리, 네 가지 구성 안에서만 만든다.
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

/** 도장 가구(옷장·화장대·액자): 나무 색을 고르면 나뭇결을 살린 무늬목으로, 그 밖의 색은 도장면으로 */
export const boardMat = (color: string, roughness = 0.5, vertical = false) => (isWoodTone(color) ? woodMat(color, vertical) : paintMat(color, roughness));

/** 패브릭(의자·쿠션·헤드보드): 촘촘한 직조 요철, 광택 없음 */
export const fabricMat = (color: string) =>
  memo(`fabric-${color}`, () => new MeshStandardMaterial({ color, ...pbr('fabric', () => createPbrMaps(fabricTexture())), roughness: 1 }));

/** 침구(이불·베개·매트리스): 면 직조 + 완만한 구김, 광택 없음 */
export const beddingMat = (color: string) =>
  memo(`bedding-${color}`, () => new MeshStandardMaterial({ color, ...pbr('bedding', () => createPbrMaps(beddingTexture())), roughness: 1 }));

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
    return new MeshStandardMaterial({ map, normalMap: flatMap(), roughnessMap: blankMap(), metalness: 0.55, roughness: 0.1 });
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
 * 창유리: 투명하지만 환경맵이 은은하게 비치는 코팅 유리.
 * 밤에는 실내 조명 반사를 줄여 창밖 네이비 야경이 주황빛으로 물들지 않게 함
 */
export const glassMat = (night = false) => memo(night ? 'glass-night' : 'glass', () => clearGlass('#10202c', night ? 0.17 : 1, 0.1));

/** 액자 앞 유리: 색 없이, 그림이 묻히지 않을 만큼 옅고 부드러운 반사만 */
export const artGlassMat = () => memo('glass-art', () => clearGlass('#000000', 0.045, 0.02, 0.1));

/**
 * 모루유리: 뒤가 뿌옇게 비치는 옅은 청록빛. 골마다 맺히는 세로 반사는 형상(Partitions)이 만듦.
 * 창 바로 앞에 세워도 새하얗게 날아가지 않도록 유리 자체 색은 어둡게, 반사는 약하고 넓게 잡음
 */
export const flutedGlassMat = () => memo('glass-fluted', () => clearGlass('#4f5856', 0.22, 0.52, 0.26));

const clearGlass = (color: string, specularIntensity: number, opacity: number, roughness = 0.04) =>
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
  });

/** 틈새·홈의 짙은 그늘 (문짝 사이, 서랍 틈, 걸레받이 턱) */
export const gapMat = () => memo('gap', () => new MeshStandardMaterial({ color: '#1d1a17', roughness: 1 }));

/** 노트북 화면: 은은한 발광 */
export const screenMat = () =>
  memo('screen', () => {
    const map = tex('screen', () => createTexture(screenTexture()));
    return new MeshStandardMaterial({ color: '#111827', emissive: new Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.9, roughness: 0.25, side: DoubleSide });
  });

/** 인쇄용지의 아주 옅은 결 (노멀 + 거칠기) */
export const paperMaps = () => {
  const { normalMap, roughnessMap } = pbr('fabric', () => createPbrMaps(fabricTexture()));
  return { normalMap, roughnessMap };
};

/** 액자 속 포스터 아트: 캔버스 천에 인쇄한 듯한 아주 옅은 결 */
export const posterMat = (variant: number) =>
  memo(`poster-${variant % 3}`, () => {
    const map = tex(`poster-${variant % 3}`, () => createTexture(posterTexture(variant)));
    return new MeshStandardMaterial({ map, ...paperMaps(), normalScale: new Vector2(0.12, 0.12), roughness: 0.8 });
  });

/** 그림자 전용: 화면에는 안 보이고 햇빛 그림자만 드리움 */
export const shadowOnlyMat = () =>
  memo('shadow-only', () => {
    const m = new MeshStandardMaterial();
    m.colorWrite = false;
    m.depthWrite = false;
    return m;
  });
