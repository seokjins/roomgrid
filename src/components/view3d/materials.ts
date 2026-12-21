import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, type Texture } from 'three';
import { brushedTexture, createTexture, fabricTexture, posterTexture, screenTexture, veneerTexture } from '../../lib/textures';

/**
 * 가구·소품이 함께 쓰는 재질 캐시.
 * 같은 종류·색이면 하나의 재질을 공유해 셰이더 전환과 메모리를 줄인다.
 * RoundedBox(ExtrudeGeometry)는 UV가 미터 단위이므로 텍스처 반복 = 1 / 타일 크기(m).
 */

const cache = new Map<string, MeshStandardMaterial>();
const texCache = new Map<string, Texture>();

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

const veneer = (vertical: boolean) =>
  tex(`veneer-${vertical}`, () => {
    const s = veneerTexture();
    return createTexture(s, 1 / s.tileW, 1 / s.tileH, vertical ? Math.PI / 2 : 0);
  });
const fabric = () =>
  tex('fabric', () => {
    const s = fabricTexture();
    return createTexture(s, 1 / s.tileW, 1 / s.tileH);
  });
const brushed = () =>
  tex('brushed', () => {
    const s = brushedTexture();
    return createTexture(s, 1 / s.tileW, 1 / s.tileH);
  });

/** 원목(무늬목): 무광 마감 */
export const woodMat = (color: string, vertical = false) =>
  memo(`wood-${color}-${vertical}`, () => new MeshStandardMaterial({ color, map: veneer(vertical), roughness: 0.62 }));

/** 패브릭(침구·러그·의자 쿠션): 미세 직조 + 무광 솜 재질 */
export const fabricMat = (color: string) =>
  memo(`fabric-${color}`, () => {
    const map = fabric();
    return new MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 0.6, roughness: 0.85 });
  });

/** 브러시드 메탈: 손잡이·의자 다리·스탠드 */
export const metalMat = (color = '#c9ccd1') =>
  memo(`metal-${color}`, () => new MeshStandardMaterial({ color, map: brushed(), metalness: 0.85, roughness: 0.25 }));

/** 반광 금속(문 손잡이 실린더) */
export const chromeMat = () => memo('chrome', () => new MeshStandardMaterial({ color: '#d7d9dd', metalness: 0.8, roughness: 0.2 }));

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

/** 창유리: 반투명 + 반사 */
export const glassMat = () =>
  memo(
    'glass',
    () =>
      new MeshPhysicalMaterial({
        color: '#dbeafe',
        roughness: 0.1,
        metalness: 0.9,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
  );

/** 노트북 화면: 은은한 발광 */
export const screenMat = () =>
  memo('screen', () => {
    const map = tex('screen', () => createTexture(screenTexture()));
    return new MeshStandardMaterial({ color: '#111827', emissive: new Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.9, roughness: 0.25 });
  });

/** 액자 속 포스터 아트 */
export const posterMat = (variant: number) =>
  memo(`poster-${variant % 3}`, () => new MeshStandardMaterial({ map: createTexture(posterTexture(variant)), roughness: 0.7 }));

/** 그림자 전용: 화면에는 안 보이고 햇빛 그림자만 드리움 */
export const shadowOnlyMat = () =>
  memo('shadow-only', () => {
    const m = new MeshStandardMaterial();
    m.colorWrite = false;
    m.depthWrite = false;
    return m;
  });
