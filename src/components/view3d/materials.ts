import { Color, CustomBlending, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, SRGBColorSpace, Vector2, type Texture } from 'three';
import {
  bathFloorTexture,
  bathWallTexture,
  beddingTexture,
  boucleTexture,
  brushedTexture,
  createPbrMaps,
  createTexture,
  disposePbrMaps,
  fabricTexture,
  lacquerTexture,
  mirrorTexture,
  plasterTexture,
  softSpotTexture,
  veneerTexture,
  type PbrMaps,
} from '../../lib/textures';
import { bookTexture } from '../../lib/bookArt';
import type { TraceTag } from '../../lib/trace/tags';

/**
 * 가구·소품이 함께 쓰는 재질 캐시.
 * 같은 종류·색이면 하나의 재질을 공유해 셰이더 전환과 메모리를 줄인다.
 * 원목·패브릭·금속은 색 + 노멀 + 거칠기 3종 세트를 쓴다.
 * RBox·SoftBox 는 UV가 미터 단위이므로 텍스처 반복 = 1 / 타일 크기(m).
 * 텍스처는 모두 밝은 무채색 바탕이라, 고른 색(material.color)을 곱해도 탁해지지 않는다.
 *
 * 부위별 물성 (거칠기 · 금속성)
 *   원목 0.58~0.72 · 0 | 천 0.90~0.96 · 0 | 도장 0.42~0.55 · 0 | 브러시드 메탈 0.24~0.38 · 0.84
 *   도기 0.16 · 0 | 유리·화면 0.10~0.18 · 0 | 거울 0.06 · 0.86
 *   수납장: 무늬목 0.62 · 0 | 도장 0.44~0.52 · 0 | 손잡이 0.25 · 0.85 | 화장대·전신거울 0.08 · 0.92
 *   가전: 새틴 금속 0.34 · 0.3 | 글로시 유리·꺼진 화면 0.12 · 0 | 수전 0.20 · 0.88 | 러그 0.95 · 0 | 토분 0.82 · 0, 유약 화분 0.32 · 0
 * 주변이 비치는 세기는 장면의 환경맵 세기에 재질의 매끈함을 곱해 정해짐 (shaderTuning 의 REFLECT)
 *
 * 텍스처 구성이나 양면 여부가 다르면 셰이더도 따로 컴파일되어 첫 로딩이 길어진다.
 * 그래서 조명을 받는 재질은 ① 단색 ② 3종 세트 ③ 양면 + 발광맵 ④ 유리 ⑤ 천(3종 세트 + 가장자리 광택) ⑥ 커튼 ⑦ 모루유리(유리 + 골 그림), 일곱 가지 구성 안에서만 만든다.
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
  shades.forEach((m) => m.dispose());
}

/** fine = 결을 그만큼 더 촘촘하게 (같은 그림을 쓰므로 GPU 메모리는 늘지 않음) */
const veneer = (vertical: boolean, fine = 1) =>
  pbr(`veneer-${vertical}-${fine}`, () => {
    const s = veneerTexture();
    return createPbrMaps(s, fine / s.tileW, fine / s.tileH, vertical ? Math.PI / 2 : 0);
  });

/** 원목(무늬목): 무광 마감 + 결을 따라 은은한 반광 */
export const woodMat = (color: string, vertical = false) =>
  memo(`wood-${color}-${vertical}`, () => new MeshStandardMaterial({ color, ...veneer(vertical), normalScale: new Vector2(0.5, 0.5), roughness: 1 }));

/** 수납장의 판재와 앞판: 결이 늘 무늬의 세로를 따라 흐르고, 가구 원목보다 조금 더 곱게 마감 (거칠기 그림의 평균 0.66 × 0.94 = 0.62) */
const timberMat = (color: string) =>
  memo(`timber-${color}`, () => new MeshStandardMaterial({ color, ...veneer(true, 1.6), normalScale: new Vector2(0.5, 0.5), roughness: 0.94 }));

/** 오크·월넛처럼 나무로 보이는 색인지 */
function isWoodTone(color: string, lightest = 0.75) {
  const { h, s, l } = new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return h > 17 / 360 && h < 45 / 360 && s > 0.25 && l < lightest;
}

export const lacquerMaps = () => pbr('lacquer', () => createPbrMaps(lacquerTexture()));

/** 도장 가구의 매끈한 에그쉘 겉면: 거칠기 0.42~0.55 사이에서 자리마다 조금씩 다름 (맵 0.81~1.0 × 0.53) */
export const lacquerMat = (color: string) =>
  memo(`lacquer-${color}`, () => new MeshStandardMaterial({ color, ...lacquerMaps(), normalScale: new Vector2(0.18, 0.18), roughness: 0.53 }));

/** 도장 가구(옷장·화장대·액자): 나무 색을 고르면 나뭇결을 살린 무늬목으로, 그 밖의 색은 반무광 도장면으로 */
export const boardMat = (color: string, vertical = false) => (isWoodTone(color) ? woodMat(color, vertical) : lacquerMat(color));

/** 수납장의 몸통과 문: 나무 색(밝은 애쉬·버치까지)이면 결이 살아 있는 무늬목, 그 밖의 색은 반무광 도장면 */
export const cabinetMat = (color: string) => (isWoodTone(color, 0.8) ? timberMat(color) : lacquerMat(color));

/** 실내뷰 천장판의 고운 엠보싱 (재질은 Ceiling 이 만듦) */
export const plasterMaps = () => pbr('plaster', () => createPbrMaps(plasterTexture()));

/** 파티션의 슬림 프레임: 나무 색이면 결이 살아 있는 무늬목, 그 밖의 색은 분체도장한 새틴 금속 */
export const slimMat = (color: string) => (isWoodTone(color, 0.8) ? timberMat(color) : satinMat(color));

/** 천: 직조 요철 + 비스듬히 볼 때 가장자리에 도는 부드러운 보풀 빛(sheen) */
const clothMat = (key: string, color: string, maps: () => PbrMaps, sheen: number) =>
  memo(
    `${key}-${color}`,
    () => new MeshPhysicalMaterial({ color, ...maps(), roughness: 1, specularIntensity: 0.5, sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.45) }),
  );

/** 패브릭(소파·빈백·의자·쿠션·헤드보드): 촘촘한 린넨 직조 요철 */
export const fabricMat = (color: string) => clothMat('fabric', color, () => pbr('fabric', () => createPbrMaps(fabricTexture())), 0.42);

/** 부클레(스툴·소품 블랭킷): 동그란 실 고리가 도톨도톨한 포근한 천 */
export const boucleMat = (color: string) => clothMat('boucle', color, () => pbr('boucle', () => createPbrMaps(boucleTexture())), 0.5);

/** 침구(이불·베개·매트리스): 면 직조 + 완만한 구김 */
export const beddingMat = (color: string) => clothMat('bedding', color, () => pbr('bedding', () => createPbrMaps(beddingTexture())), 0.32);

const brushedMaps = () => pbr('brushed', () => createPbrMaps(brushedTexture(), undefined, undefined, Math.PI / 2));

/** 브러시드 메탈: 손잡이·스탠드. 결은 세로로(봉은 길이를 따라) 흐름 */
export const metalMat = (color = '#c9ccd1') =>
  memo(`metal-${color}`, () => new MeshStandardMaterial({ color, ...brushedMaps(), normalScale: new Vector2(0.24, 0.24), metalness: 0.84, roughness: 1 }));

/** 의자·테이블의 쇠 골조와 황동 캡: 손잡이보다 조금 더 곱게 닦은 브러시드 메탈 (거칠기 그림의 평균 0.31 × 0.91 = 0.28) */
export const frameMat = (color: string) =>
  memo(`frame-${color}`, () => new MeshStandardMaterial({ color, ...brushedMaps(), normalScale: new Vector2(0.24, 0.24), metalness: 0.82, roughness: 0.91 }));

/** 수납장의 손잡이: 곱게 닦은 브러시드 메탈 (거칠기 그림의 평균 0.31 × 0.81 = 0.25) */
export const pullMat = (color: string) =>
  memo(`pull-${color}`, () => new MeshStandardMaterial({ color, ...brushedMaps(), normalScale: new Vector2(0.2, 0.2), metalness: 0.85, roughness: 0.81 }));

/** 도장 강판(원형 테이블의 기둥): 매끈한 새틴 도장 + 금속의 옅은 비침 */
export const steelMat = (color: string) =>
  memo(`steel-${color}`, () => new MeshStandardMaterial({ color, ...lacquerMaps(), normalScale: new Vector2(0.16, 0.16), metalness: 0.2, roughness: 0.46 }));

/** 냉장고·세탁기·트롤리의 겉면: 얼룩 없이 고르게 닦은 새틴 금속 */
export const satinMat = (color: string) => memo(`satin-${color}`, () => new MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.34 }));

/** 수전: 물때 없이 닦은 스테인리스 */
export const faucetMat = () => memo('faucet', () => new MeshStandardMaterial({ color: '#dcdfe3', metalness: 0.88, roughness: 0.2 }));

/**
 * 거울면: 환경맵이 은은하게 비치고, 방이 비친 듯한 옅은 명암이 깔림.
 * 방을 한 번 더 그리는 진짜 반사는 태블릿에 무거워 쓰지 않는다. 무늬는 거울 가운데(UV 0,0)가 그림 가운데에 오게 맞춤
 */
export const mirrorMat = (metalness = 0.86, roughness = 0.06) =>
  memo(`mirror-${metalness}-${roughness}`, () => {
    const map = tex('mirror', () => {
      const t = createTexture(mirrorTexture(), 1, 0.5);
      t.offset.set(0.5, 0.5);
      return t;
    });
    return new MeshStandardMaterial({ map, normalMap: flatMap(), roughnessMap: blankMap(), metalness, roughness, userData: { trace: 'mirror' satisfies TraceTag } });
  });

/** 반광 금속(잠금장치·경첩) */
export const chromeMat = () => memo('chrome', () => new MeshStandardMaterial({ color: '#d7d9dd', metalness: 0.85, roughness: 0.22 }));

/** 도장면(옷장 문·몰딩·창틀): 은은한 반광 */
export const paintMat = (color: string, roughness = 0.55) =>
  memo(`paint-${color}-${roughness}`, () => new MeshStandardMaterial({ color, roughness }));

/** 플라스틱(의자 틀·바퀴·손잡이) */
export const plasticMat = (color: string, roughness = 0.4) =>
  memo(`plastic-${color}-${roughness}`, () => new MeshStandardMaterial({ color, roughness, metalness: 0.05 }));

/** 책: 책등과 표지, 속지를 담은 그림 한 장 (lib/bookArt) */
export const bookMat = () =>
  memo('books', () => new MeshStandardMaterial({ map: tex('books', () => createTexture(bookTexture())), normalMap: flatMap(), roughnessMap: blankMap(), roughness: 0.74 }));

/** 도자기(머그·화분) */
export const ceramicMat = (color: string) =>
  memo(`ceramic-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.32 }));

/** 유약을 두껍게 입힌 욕실 도기(변기·세면대) */
export const glazeMat = (color: string) =>
  memo(`glaze-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.16 }));

/** 깊은 광택의 검은 유리판(렌지대에 놓인 전자레인지의 문) */
export const panelMat = (color = '#0c0f13') => memo(`panel-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.13 }));

/** 가전의 글로시 다크 유리: 세탁기 문 테, 인덕션 상판, 꺼진 화면 */
export const glossMat = (color = '#0b0e12') => memo(`gloss-${color}`, () => new MeshStandardMaterial({ color, roughness: 0.12 }));

/** 조작부의 작은 표시창: 검은 유리 속에서 은은하게 켜진 글자빛 */
export const ledMat = (color: string) =>
  memo(`led-${color}`, () => new MeshStandardMaterial({ color: '#11161b', emissive: new Color(color), emissiveMap: blankMap(), emissiveIntensity: 0.55, roughness: 0.2, side: DoubleSide }));

/** 벽을 자른 단면과 바깥면의 색 */
export const SHELL_COLOR = '#f3f2f0';
/**
 * 벽지·타일 바로 뒤에 선 벽체. 위가 트인 전체뷰에서는 잘린 단면으로 보임.
 * 깊이를 살짝 뒤로 물려(polygonOffset) 벽지 조각의 이음매에 벽체 모서리가 점점이 비치지 않게 함
 */
export const shellMat = () => memo('shell', () => new MeshStandardMaterial({ color: SHELL_COLOR, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1 }));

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

/**
 * 창유리: 투명하지만 환경맵이 은은하게 비치는 코팅 유리. 반사의 세기는 시간에 따라 바뀌므로 창(WindowUnit)이 직접 정함.
 * soft = 후처리 없이 그리는 실내뷰: 반사가 이미 화면 밝기로 바뀐 색 위에 더해져 하늘이 하얗게 날아가므로 아주 옅게
 */
export const windowGlassMat = (soft: boolean) => memo(`glass-window${soft ? '-soft' : ''}`, () => clearGlass('#10202c', soft ? 0.07 : 1, 0.1));

/** 액자 앞 유리: 색 없이, 그림이 묻히지 않을 만큼 옅고 부드러운 반사만 */
export const artGlassMat = () => memo('glass-art', () => clearGlass('#000000', 0.045, 0.02, 0.1));

/**
 * 모루유리의 골 하나 (가로 = 골 한 칸): 볼록한 가운데는 맑고, 빛이 크게 꺾이는 골 사이로 갈수록 뽀얗고 짙음.
 * 그림으로 넣으면 멀리서는 밉맵이 고르게 섞으므로 촘촘한 골이 어른거리지 않는다. clear = 가운데가 비치는 정도(골 사이 대비)
 */
const fluteMap = (clear: number) => flutes(`flute-${clear}`, (a) => clear + (1 - clear) * a * a, (veil) => 0.43 + 0.57 * veil);

/** 파티션의 굵은 골: 가운데는 더 맑고, 그 양옆에 빛이 모인 밝은 줄이 서고, 골과 골이 만나는 자리는 가늘고 짙음 */
const reedMap = () => flutes('flute-reed', (a) => 0.24 + 0.76 * a ** 1.5, (veil, a) => 0.3 + 0.3 * veil + 0.5 * Math.exp(-(((a - 0.6) / 0.2) ** 2)) - 0.26 * Math.max(0, (a - 0.84) / 0.16));

/** 골 하나의 뽀얀 정도(veil)와 밝기(tone)를 가로 32칸에 적음. a = 골 가운데에서 떨어진 정도 (0~1) */
const flutes = (key: string, veilAt: (a: number) => number, toneAt: (veil: number, a: number) => number) =>
  tex(key, () => {
    const n = 32;
    const data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = Math.abs(((i + 0.5) / n) * 2 - 1);
      const veil = veilAt(a);
      const tone = toneAt(veil, a);
      data.set([tone, tone, tone, veil].map((v) => Math.round(v * 255)), i * 4);
    }
    const t = new DataTexture(data, n, 1);
    t.wrapS = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  });

/**
 * 모루유리: 골과 골 사이가 뽀얗게 맺히는 옅은 청록빛 유리. 골마다 맺히는 세로 반사는 형상(Partitions)이 만듦.
 * 창 바로 앞에 세워도 새하얗게 날아가지 않도록 유리 자체 색은 어둡게 잡음
 */
export const flutedGlassMat = () => memo('glass-fluted', () => clearGlass('#6b7775', 0.55, 0.86, 0.14, 'fluted', reedMap()));

/** 슬라이딩 중문의 반투명 유리: 모루유리보다 뽀얗고 짙어, 뒤가 형태만 비침 */
export const milkyGlassMat = () => memo('glass-milky', () => clearGlass('#949e9c', 0.4, 0.95, 0.24, 'fluted', fluteMap(0.73)));

/** 세탁기 문의 창: 안쪽 드럼이 비치는 짙은 유리 */
export const portholeMat = () => memo('glass-porthole', () => clearGlass('#090c10', 0.8, 0.36, 0.05));

/** 작은 유리병(디퓨저·향수): 안에 담긴 것이 비치는 맑은 유리 */
export const bottleMat = () => memo('glass-bottle', () => clearGlass('#3b4a46', 0.55, 0.2, 0.05));

const clearGlass = (color: string, specularIntensity: number, opacity: number, roughness = 0.04, trace: TraceTag = 'pane', map?: Texture) =>
  new MeshPhysicalMaterial({
    // 면 자체는 거의 투명한 어두운 색, 반사는 투명도와 상관없이 그대로 더함 → 창밖이 뿌옇게 뜨지 않음
    color,
    ...(map && { map }),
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

/** 인쇄용지의 아주 옅은 결 (노멀 + 거칠기) */
export const paperMaps = () => {
  const { normalMap, roughnessMap } = pbr('fabric', () => createPbrMaps(fabricTexture()));
  return { normalMap, roughnessMap };
};

const shades = new Map<number, MeshBasicMaterial>();

/** 둥글게 옅어지는 그늘 한 장을 덧칠하는 얇은 판 (가구 밑 바닥, 액자 뒤 벽). 그림 한 장을 모두 함께 씀 */
export function shadeMat(opacity: number): MeshBasicMaterial {
  const hit = shades.get(opacity);
  if (hit) return hit;
  const alphaMap = tex('soft-spot', () => createTexture(softSpotTexture(), 1, 1, 0, false));
  const m = new MeshBasicMaterial({ color: '#17130f', alphaMap, transparent: true, opacity, depthWrite: false });
  shades.set(opacity, m);
  return m;
}

/** 그림자 전용: 화면에는 안 보이고 햇빛 그림자만 드리움 */
export const shadowOnlyMat = () =>
  memo('shadow-only', () => {
    const m = new MeshStandardMaterial();
    m.colorWrite = false;
    m.depthWrite = false;
    return m;
  });
