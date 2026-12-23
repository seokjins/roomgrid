import { Color, CustomBlending, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector2, type Texture } from 'three';
import {
  beddingTexture,
  brushedTexture,
  createPbrMaps,
  createTexture,
  disposePbrMaps,
  fabricTexture,
  posterTexture,
  screenTexture,
  veneerTexture,
  type PbrMaps,
} from '../../lib/textures';

/**
 * 가구·소품이 함께 쓰는 재질 캐시.
 * 같은 종류·색이면 하나의 재질을 공유해 셰이더 전환과 메모리를 줄인다.
 * 원목·패브릭·금속은 색 + 노멀 + 거칠기 3종 세트를 쓴다.
 * RoundedBox·SoftBox 는 UV가 미터 단위이므로 텍스처 반복 = 1 / 타일 크기(m).
 */

const cache = new Map<string, MeshStandardMaterial>();
const texCache = new Map<string, Texture>();
const pbrCache = new Map<string, PbrMaps>();

function memo<T extends MeshStandardMaterial>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit) return hit as T;
  const m = make();
  cache.set(key, m);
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

/** 패브릭(의자·쿠션·헤드보드): 촘촘한 직조 요철, 광택 없음 */
export const fabricMat = (color: string) =>
  memo(`fabric-${color}`, () => new MeshStandardMaterial({ color, ...pbr('fabric', () => createPbrMaps(fabricTexture())), roughness: 1 }));

/** 침구(이불·베개·매트리스): 면 직조 + 완만한 구김, 광택 없음 */
export const beddingMat = (color: string) =>
  memo(`bedding-${color}`, () => new MeshStandardMaterial({ color, ...pbr('bedding', () => createPbrMaps(beddingTexture())), roughness: 1 }));

/** 브러시드 메탈: 손잡이·의자 다리·스탠드 */
export const metalMat = (color = '#c9ccd1') =>
  memo(`metal-${color}`, () => new MeshStandardMaterial({ color, ...pbr('brushed', () => createPbrMaps(brushedTexture())), metalness: 0.9, roughness: 1 }));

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

/** 잎사귀: 양면, 약간의 광택 */
export const leafMat = (color: string) =>
  memo(`leaf-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.55, side: DoubleSide }));

/**
 * 창유리: 투명하지만 환경맵이 은은하게 비치는 코팅 유리.
 * 밤에는 실내 조명 반사를 줄여 창밖 네이비 야경이 주황빛으로 물들지 않게 함
 */
export const glassMat = (night = false) =>
  memo(
    night ? 'glass-night' : 'glass',
    () =>
      new MeshPhysicalMaterial({
        // 면 자체는 거의 투명한 어두운 색, 반사는 투명도와 상관없이 그대로 더함 → 창밖이 뿌옇게 뜨지 않음
        color: '#10202c',
        roughness: 0.04,
        metalness: 0,
        ior: 1.5,
        reflectivity: 0.6,
        specularIntensity: night ? 0.2 : 1,
        clearcoat: night ? 0.1 : 1,
        clearcoatRoughness: 0.03,
        transparent: true,
        opacity: 0.1,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        depthWrite: false,
      }),
  );

/** 틈새·홈의 짙은 그늘 (문짝 사이, 서랍 틈, 걸레받이 턱) */
export const gapMat = () => memo('gap', () => new MeshStandardMaterial({ color: '#1d1a17', roughness: 1 }));

/** 노트북 화면: 은은한 발광 */
export const screenMat = () =>
  memo('screen', () => {
    const map = tex('screen', () => createTexture(screenTexture()));
    return new MeshStandardMaterial({ color: '#111827', emissive: new Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.9, roughness: 0.25 });
  });

/** 액자 속 포스터 아트 */
export const posterMat = (variant: number) =>
  memo(`poster-${variant % 3}`, () => new MeshStandardMaterial({ map: tex(`poster-${variant % 3}`, () => createTexture(posterTexture(variant))), roughness: 0.7 }));

/** 그림자 전용: 화면에는 안 보이고 햇빛 그림자만 드리움 */
export const shadowOnlyMat = () =>
  memo('shadow-only', () => {
    const m = new MeshStandardMaterial();
    m.colorWrite = false;
    m.depthWrite = false;
    return m;
  });
