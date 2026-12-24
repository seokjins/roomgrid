import {
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RGBAIntegerFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector3,
  WebGLArrayRenderTarget,
  type BufferGeometry,
  type Color,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { LIGHT, LIGHT_TEXELS, MATERIAL_TEXELS, ROW, STACK } from './kernel';

/** 방(형상·재질·조명)을 셰이더가 읽는 데이터 텍스처로 옮김 */

/** 추적용 재질 한 벌 */
export interface Surface {
  /** kernel 의 KIND */
  kind: number;
  color: Color;
  roughness: number;
  metalness: number;
  emissive: Color;
  /** kernel 의 GLOW */
  glow: number;
  map: Texture | null;
  normalMap: Texture | null;
  roughnessMap: Texture | null;
  emissiveMap: Texture | null;
  normalScale: number;
  specular: number;
  sheen: number;
  sheenColor: Color;
  sheenRoughness: number;
  /** 천이 빛을 막는 비율 (정점 색 알파에 곱함) */
  opacity: number;
}

/** 광원 하나. u·v 는 마주 보는 두 변을 잇는 벡터, 빛은 u×v 쪽으로 나감 */
export interface Lamp {
  type: number;
  position: Vector3;
  /** 면광원은 밝기(휘도), 전구는 광도 */
  color: Color;
  u?: Vector3;
  v?: Vector3;
  /** 전구 반지름 */
  radius?: number;
}

/** BVH 를 만들 때의 설정: 재질별 묶음이 있어도 나무는 하나로(indirect), 깊이는 셰이더가 미뤄 둘 수 있는 가지 수를 넘지 않게 */
export const BVH_OPTIONS = { indirect: true, maxLeafTris: 3, maxDepth: STACK - 2 };

function dataTexture(data: Float32Array | Uint32Array, width: number, height: number) {
  const float = data instanceof Float32Array;
  const t = new DataTexture(data, width, height, float ? RGBAFormat : RGBAIntegerFormat, float ? FloatType : UnsignedIntType);
  if (!float) t.internalFormat = 'RGBA32UI';
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** 칸 수에 맞는, 가로 ROW 칸짜리 배열 */
const rows = (texels: number) => Math.max(1, Math.ceil(texels / ROW));

/** 자식 상자 두 개를 부모 한 칸씩에 담은 BVH. 좌표는 방 상자를 65535 로 나눈 정수 (바깥쪽으로 올림해 놓치는 면이 없음) */
function packNodes(bvh: MeshBVH) {
  const [root, ...others] = (bvh as unknown as { _roots: ArrayBuffer[] })._roots;
  if (others.length) throw new Error('BVH 가 여러 개로 나뉘어 추적할 수 없습니다.');
  const f = new Float32Array(root);
  const u = new Uint32Array(root);
  const s = new Uint16Array(root);
  const min = [f[0], f[1], f[2]];
  const step = [0, 1, 2].map((k) => Math.max(1e-6, f[3 + k] - f[k]) / 65535);
  const leaf = (n: number) => s[n * 2 + 15] === 0xffff;
  const inner = Math.max(1, (root.byteLength / 32 - 1) / 2);
  const height = rows(inner * 2);
  const out = new Uint32Array(ROW * height * 4);
  let used = 0;
  const box = (at: number, n: number, ref: number) => {
    for (let k = 0; k < 3; k++) {
      const lo = Math.max(0, Math.floor((f[n + k] - min[k]) / step[k]) - 1);
      const hi = Math.min(65535, Math.ceil((f[n + 3 + k] - min[k]) / step[k]) + 1);
      out[at + k] = (lo | (hi << 16)) >>> 0;
    }
    out[at + 3] = ref;
  };
  const leafRef = (n: number) => (0x80000000 | (s[n * 2 + 14] << 24) | u[n + 6]) >>> 0;
  const visit = (n: number): number => {
    const id = used++;
    [n + 8, u[n + 6]].forEach((child, k) => box((id * 2 + k) * 4, child, leaf(child) ? leafRef(child) : visit(child)));
    return id;
  };
  if (leaf(0)) {
    box(0, 0, leafRef(0));
    // 두 번째 자식은 뒤집힌 빈 상자
    out.set([65535, 65535, 65535, leafRef(0)], 4);
  } else visit(0);
  return { texture: dataTexture(out, ROW, height), min: new Vector3(...min), step: new Vector3(...step) };
}

/** 법선을 두 수로 접음 (팔면체 전개) */
function fold(x: number, y: number, z: number, out: Float32Array, at: number) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [a, b] = [x / l, y / l];
  out[at] = z >= 0 ? a : (1 - Math.abs(b)) * (a >= 0 ? 1 : -1);
  out[at + 1] = z >= 0 ? b : (1 - Math.abs(a)) * (b >= 0 ? 1 : -1);
}

/** 삼각형·꼭짓점: 잎에 담긴 순서대로 늘어놓아 색인 없이 바로 읽음. 무늬 반복·회전은 UV 에 미리 계산 */
function packTriangles(geometry: BufferGeometry, bvh: MeshBVH, surfaces: Surface[], surfaceOf: number[]) {
  const { position, normal, uv, color, materialIndex } = geometry.attributes;
  const index = geometry.index!.array;
  const count = index.length / 3;
  const height = rows(count * 3);
  const tris = new Float32Array(ROW * height * 4);
  const verts = new Float32Array(ROW * height * 4);
  const turns = surfaces.map((s) => {
    const t = s.map ?? s.normalMap ?? s.roughnessMap ?? s.emissiveMap;
    if (t?.matrixAutoUpdate) t.updateMatrix();
    return (t?.matrix ?? new Matrix3()).elements;
  });
  const [p, n, w] = [position.array, normal.array, uv.array];
  const { resolveTriangleIndex: resolve } = bvh as unknown as { resolveTriangleIndex: (i: number) => number };
  for (let i = 0; i < count; i++) {
    const from = resolve(i) * 3;
    const [a, b, c] = [index[from], index[from + 1], index[from + 2]];
    const id = surfaceOf[materialIndex.getX(a)];
    const s = surfaces[id];
    const m = turns[id];
    const at = i * 12;
    for (let k = 0; k < 3; k++) {
      tris[at + k] = p[a * 3 + k];
      tris[at + 4 + k] = p[b * 3 + k] - p[a * 3 + k];
      tris[at + 8 + k] = p[c * 3 + k] - p[a * 3 + k];
    }
    tris[at + 3] = s.kind;
    tris[at + 7] = id;
    tris[at + 11] = s.opacity * (color ? (color.getW(a) + color.getW(b) + color.getW(c)) / 3 : 1);
    [a, b, c].forEach((q, k) => {
      fold(n[q * 3], n[q * 3 + 1], n[q * 3 + 2], verts, at + k * 4);
      const [x, y] = [w[q * 2], w[q * 2 + 1]];
      verts[at + k * 4 + 2] = m[0] * x + m[3] * y + m[6];
      verts[at + k * 4 + 3] = m[1] * x + m[4] * y + m[7];
    });
  }
  return { tris: dataTexture(tris, ROW, height), verts: dataTexture(verts, ROW, height), count };
}

/** 이 크기보다 큰 무늬는 큰 묶음(1024)에 */
const LARGE = 600;

/** 화면 밖에서 텍스처를 한 장씩 옮겨 그려 셰이더가 번호로 골라 읽는 묶음을 만듦. 색은 제곱근으로 눌러 담아 어두운 색이 뭉개지지 않음 */
function packMaps(gl: WebGLRenderer, textures: Texture[]) {
  const quad = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    uniforms: { map: { value: null }, color: { value: false } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform bool color; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(color ? sqrt(c.rgb) : c.rgb, 1.0); }',
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const scene = new Scene().add(new Mesh(quad, material));
  const camera = new OrthographicCamera();
  const raw = gl.getContext() as WebGL2RenderingContext;
  const bundle = (list: Texture[], size: number) => {
    const target = new WebGLArrayRenderTarget(size, size, Math.max(1, list.length), { depthBuffer: false });
    Object.assign(target.texture, { format: RGBAFormat, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: false });
    list.forEach((t, layer) => {
      material.uniforms.map.value = t;
      material.uniforms.color.value = t.colorSpace === SRGBColorSpace;
      gl.setRenderTarget(target, layer);
      gl.render(scene, camera);
      t.dispose();
    });
    if (!list.length) {
      gl.setRenderTarget(target, 0);
      gl.clear();
    }
    gl.setRenderTarget(null);
    gl.state.bindTexture(raw.TEXTURE_2D_ARRAY, (gl.properties.get(target.texture) as { __webglTexture: WebGLTexture }).__webglTexture);
    raw.generateMipmap(raw.TEXTURE_2D_ARRAY);
    gl.state.unbindTexture();
    return target;
  };
  const sizeOf = (t: Texture) => Math.max(t.image?.width ?? 0, t.image?.height ?? 0);
  const small = textures.filter((t) => sizeOf(t) <= LARGE);
  const large = textures.filter((t) => sizeOf(t) > LARGE);
  const result = { small: bundle(small, 512), large: bundle(large, 1024), idOf: (t: Texture) => (small.includes(t) ? small.indexOf(t) : 100 + large.indexOf(t)) };
  quad.dispose();
  material.dispose();
  return result;
}

function packSurfaces(surfaces: Surface[], idOf: (t: Texture | null) => number) {
  const data = new Float32Array(MATERIAL_TEXELS * surfaces.length * 4);
  surfaces.forEach((s, i) => {
    data.set(
      [
        ...s.color.toArray(), s.roughness,
        ...s.emissive.toArray(), s.metalness,
        idOf(s.map), idOf(s.normalMap), idOf(s.roughnessMap), idOf(s.emissiveMap),
        s.normalScale, s.specular, s.sheen, s.glow,
        ...s.sheenColor.toArray(), s.sheenRoughness,
      ],
      i * MATERIAL_TEXELS * 4,
    );
  });
  return dataTexture(data, MATERIAL_TEXELS, surfaces.length);
}

/** 광원 목록. 어느 광원을 볼지 고를 때 쓰도록 내보내는 빛의 양을 함께 담음 */
function packLamps(lamps: Lamp[]) {
  const height = Math.max(1, lamps.length);
  const data = new Float32Array(LIGHT_TEXELS * height * 4);
  const size = (l: Lamp) => (l.type === LIGHT.ball ? (l.radius ?? 0.03) : l.u!.length() * l.v!.length() * (l.type === LIGHT.disc ? Math.PI / 4 : 1));
  // 전구의 색은 세기(칸델라)라 같은 식으로 견주려고 네 배
  const flux = lamps.map((l) => (l.color.r + l.color.g + l.color.b) * (l.type === LIGHT.ball ? 4 : size(l)));
  const total = Math.max(1e-6, ...flux);
  lamps.forEach((l, i) => {
    const [u, v] = [l.u ?? new Vector3(), l.v ?? new Vector3()];
    // 아주 약한 광원도 가끔은 고르게 해서 튀는 점을 막음
    data.set([...l.position.toArray(), l.type, ...l.color.toArray(), 0, ...u.toArray(), Math.max(0.01, flux[i] / total), ...v.toArray(), size(l)], i * LIGHT_TEXELS * 4);
  });
  return dataTexture(data, LIGHT_TEXELS, height);
}

/** 같은 그림을 쓰는 텍스처끼리는 한 장만 (복제본도 그림은 하나). 1×1 채움용은 무늬가 없는 것과 같음 */
const keyOf = (t: Texture) => `${t.source.uuid}:${t.colorSpace}`;

export function packScene(gl: WebGLRenderer, input: { geometry: BufferGeometry; bvh: MeshBVH; surfaces: Surface[]; surfaceOf: number[]; lamps: Lamp[] }) {
  const { surfaces, lamps } = input;
  const nodes = packNodes(input.bvh);
  const { tris, verts, count } = packTriangles(input.geometry, input.bvh, surfaces, input.surfaceOf);

  const unique = new Map<string, Texture>();
  for (const s of surfaces) {
    for (const t of [s.map, s.normalMap, s.roughnessMap, s.emissiveMap]) {
      if (!t || (t.image?.width ?? 0) <= 1 || unique.has(keyOf(t))) continue;
      // 원본은 실시간 화면의 렌더러가 쓰고 있으므로 복제본을 올렸다가 바로 해제
      const copy = t.clone();
      copy.matrixAutoUpdate = false;
      copy.matrix.identity();
      copy.needsUpdate = true;
      unique.set(keyOf(t), copy);
    }
  }
  const maps = packMaps(gl, [...unique.values()]);
  const idOf = (t: Texture | null) => {
    const copy = t && unique.get(keyOf(t));
    return copy ? maps.idOf(copy) : -1;
  };
  const mats = packSurfaces(surfaces, idOf);
  // 창·간접등처럼 넓은 면광원을 앞에 두어, 되튄 빛은 앞쪽만 확인
  const order = [...lamps].sort((a, b) => a.type - b.type);
  const lampTexture = packLamps(order);
  return {
    triangles: count,
    uniforms: {
      nodes: { value: nodes.texture },
      boxMin: { value: nodes.min },
      boxScale: { value: nodes.step },
      tris: { value: tris },
      verts: { value: verts },
      mats: { value: mats },
      lamps: { value: lampTexture },
      smallMaps: { value: maps.small.texture },
      largeMaps: { value: maps.large.texture },
      windowCount: { value: order.filter((l) => l.type === LIGHT.window).length },
      areaCount: { value: order.filter((l) => l.type <= LIGHT.rect).length },
      lampCount: { value: order.length },
    },
    dispose() {
      [nodes.texture, tris, verts, mats, lampTexture].forEach((t) => t.dispose());
      maps.small.dispose();
      maps.large.dispose();
    },
  };
}

export type PackedScene = ReturnType<typeof packScene>;
