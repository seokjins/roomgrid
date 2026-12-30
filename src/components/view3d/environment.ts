import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  CubeUVReflectionMapping,
  DoubleSide,
  FrontSide,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  OrthographicCamera,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type Side,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { accentShownColor, floorShownColor, wallShownColor } from '../../data/interiorCatalog';
import { sunPatch } from '../../lib/roomLight';
import { coverOf } from '../../lib/treatments';
import { verandaDim } from '../../lib/veranda';
import { useDayClock } from '../../store/dayClock';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { InteriorSettings, Opening, Room, Wall, WindowOpening } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { LAMP_COLOR } from './lampColor';

/**
 * 반사 환경(IBL). 외부 HDRI 없이 코드로 만든 방을 굽는다.
 * 굽는 일은 비싸므로 방·벽색·바닥색이 바뀔 때만 하고, 시간에 따라 바뀌는 것은 미리 구워 둔 겹을 섞는 비율뿐이다.
 * 그래서 채광을 재생하는 동안에도 다시 굽지 않고, 창빛·등불의 색과 밝기가 끊김 없이 이어진다.
 */

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
/** 반사를 재는 높이 (m): 책상과 눈높이 사이 */
const PROBE_Y = 1.15;
/** 색 고르기·방 크기를 끄는 동안 매번 굽지 않고, 이만큼 멈추면 한 번 구움 (ms) */
const SETTLE = 90;
/** 재생 중에는 눈에 보일 만큼 바뀌었을 때만 다시 섞음 */
const VISIBLE = 0.008;

const BLACK = new Color(0, 0, 0);

/** 구울 방의 발광판 하나. 겹마다 다른 색으로 칠해 여러 번 구움 */
interface Panel {
  mesh: Mesh<PlaneGeometry | CircleGeometry | BoxGeometry, MeshBasicMaterial>;
  colors: Color[];
}

function panelRoom() {
  const scene = new Scene();
  const [plane, circle, box] = [new PlaneGeometry(), new CircleGeometry(1, 48), new BoxGeometry()];
  const panels: Panel[] = [];
  return {
    scene,
    add(shape: 'plane' | 'circle' | 'box', matrix: Matrix4, colors: Color[], side: Side = DoubleSide) {
      const mesh = new Mesh<PlaneGeometry | CircleGeometry | BoxGeometry, MeshBasicMaterial>({ plane, circle, box }[shape], new MeshBasicMaterial({ side, toneMapped: false }));
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(matrix);
      panels.push({ mesh, colors });
      scene.add(mesh);
    },
    paint(layer: number) {
      for (const { mesh, colors } of panels) mesh.material.color.copy(colors[layer] ?? BLACK);
    },
    dispose() {
      [plane, circle, box].forEach((g) => g.dispose());
      panels.forEach((p) => p.mesh.material.dispose());
    },
  };
}

const place = (x: number, y: number, z: number, w: number, h: number, d = 1, rx = 0, ry = 0) =>
  new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeRotationX(rx)).scale(new Vector3(w, h, d));

/** 전체뷰의 밤: 어두운 웜톤 방 + 천장 간접등 띠 + 스탠드 + 남색 창 */
function bakeNight(pmrem: PMREMGenerator): WebGLRenderTarget {
  const room = panelRoom();
  const panel = (color: string, power: number, [x, y, z]: number[], [w, h, d]: number[], inside = false) =>
    room.add('box', place(x, y, z, w, h, d), [new Color(color).multiplyScalar(power)], inside ? BackSide : FrontSide);
  panel('#85715d', 0.5, [0, 0, 0], [10, 6, 10], true);
  panel('#d9cdbd', 0.85, [0, 2.96, 0], [9.8, 0.06, 9.8]);
  panel('#6b4a30', 0.4, [0, -2.9, 0], [9.8, 0.1, 9.8]);
  panel('#ffbe7a', 7, [0, 2.9, -4.6], [8.5, 0.12, 0.5]);
  panel('#ffbe7a', 7, [0, 2.9, 4.6], [8.5, 0.12, 0.5]);
  panel('#ffad5c', 9, [-3.6, -0.6, -4], [0.9, 1, 0.9]);
  panel('#1c2c5e', 0.9, [4.9, 0.4, 0], [0.1, 2.6, 3.4]);
  room.paint(0);
  const map = pmrem.fromScene(room.scene, 0.035);
  room.dispose();
  return map;
}

/** 전체뷰의 낮: Three.js RoomEnvironment (스튜디오처럼 고른 빛) */
function bakeStudio(pmrem: PMREMGenerator): WebGLRenderTarget {
  const source = new RoomEnvironment();
  const map = pmrem.fromScene(source, 0.04);
  source.dispose();
  return map;
}

interface RoomLook {
  room: Room;
  openings: Opening[];
  interior: InteriorSettings;
  light: string;
  cove: string;
}

/**
 * 실내뷰: 지금 방을 그대로 본뜬 방. 창은 실제 자리·크기의 하늘빛 판, 벽·바닥·천장은 지금 고른 색이 빛을 되돌리는 판이라
 * 가구 문짝·금속·유리·마루에 "이 방의 창"이 비치고, 창을 마주 본 면은 밝고 등진 면은 차분해진다.
 * 겹 0 = 창빛을 받은 면, 겹 1 = 등불을 받은 면과 등, 겹 2 = 빛의 근원 (빨강: 창, 초록: 스탠드, 파랑: 햇살이 닿은 바닥)
 */
function bakeRoom(pmrem: PMREMGenerator, { room, openings, interior, light, cove }: RoomLook): WebGLRenderTarget[] {
  const [W, D, H] = [M(room.width), M(room.depth), M(room.wallHeight)];
  const wall = wallShownColor(interior);
  const windows = openings.filter((o): o is WindowOpening => o.kind === 'window');
  const glassWalls = new Set(windows.map((o) => o.wall));
  const lamp = new Color(light);
  const scene = panelRoom();
  const surface = (matrix: Matrix4, color: Color, byDay: number, byLamp: number, patch = 0) =>
    scene.add('plane', matrix, [color.clone().multiplyScalar(byDay), color.clone().multiply(lamp).multiplyScalar(byLamp), new Color(0, 0, patch)]);

  surface(place(0, -PROBE_Y, 0, W, D, 1, -Math.PI / 2), groundColor(interior), 0.52, 0.4, 1);
  surface(place(0, H - PROBE_Y, 0, W, D, 1, Math.PI / 2), new Color('#f8f5f0'), 0.66, 0.5);
  for (const w of WALLS) {
    const t = wallTransform(w, room);
    const base = place(t.position[0], -PROBE_Y, t.position[2], 1, 1, 1, 0, t.rotationY);
    const color = new Color(interior.accentWall?.wall === w ? accentShownColor(interior.accentWall) : wall);
    const length = M(t.length);
    // 창이 난 벽은 빛을 등져 가장 어둡고, 나머지 벽은 창빛을 받아 밝음
    surface(base.clone().multiply(place(length / 2, H / 2, 0, length, H)), color, glassWalls.has(w) ? 0.4 : 0.76, 0.36);
    for (const o of windows) {
      if (o.wall !== w) continue;
      const [u0, u1] = wallSpan(o.offset, o.width, t.length, t.flip);
      const n = o.width < 150 ? 2 : 3;
      const pane = M(o.width) / n;
      // 창짝 사이 창살이 비치도록 유리를 나눠 놓음
      for (let i = 0; i < n; i++) {
        const at = place(M(Math.min(u0, u1)) + pane * (i + 0.5), M(o.sillHeight + o.height / 2), 0.02, Math.max(0.05, pane - 0.08), Math.max(0.05, M(o.height) - 0.14));
        scene.add('plane', base.clone().multiply(at), [BLACK, BLACK, new Color(coverOf(o).sky * verandaDim(o), 0, 0)]);
      }
    }
  }
  scene.add('circle', place(0, H - PROBE_Y - 0.03, 0, 0.32, 0.32, 0.32, Math.PI / 2), [BLACK, lamp.clone().multiplyScalar(4.5), BLACK]);
  scene.add('plane', place(0, H - PROBE_Y - 0.08, -D / 2 + 0.05, W * 0.8, 0.12), [BLACK, new Color(cove).multiplyScalar(1.6), BLACK]);
  const [x, z] = toWorld(room.width * 0.18, room.depth * 0.18, room);
  scene.add('plane', place(x, -0.25, z, 0.3, 0.26, 1, 0, Math.atan2(-x, -z)), [BLACK, BLACK, new Color(0, 1, 0)]);

  const maps = [0, 1, 2].map((layer) => {
    scene.paint(layer);
    return pmrem.fromScene(scene.scene, 0, 0.05, 60);
  });
  scene.dispose();
  return maps;
}

/** 바닥이 되돌리는 빛의 색 (여러 번 오간 빛이라 바닥 색보다 옅음) */
const groundColor = (interior: InteriorSettings) => new Color(floorShownColor(interior)).lerp(new Color('#ffffff'), 0.5);

/** 구워 둔 겹을 정해진 비율로 더해 한 장으로 만듦. 겹 0·1 은 색을 곱하고, 겹 2 는 채널마다 다른 색을 입힘 */
class Mixer {
  readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
  private readonly material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
    uniforms: Object.fromEntries([
      ...['uA', 'uB', 'uC'].map((k) => [k, { value: null as Texture | null }]),
      ...['uDay', 'uLamp', 'uRed', 'uGreen', 'uBlue'].map((k) => [k, { value: new Color(0, 0, 0) }]),
    ]),
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
      varying vec2 vAt;
      uniform sampler2D uA, uB, uC;
      uniform vec3 uDay, uLamp, uRed, uGreen, uBlue;
      void main() {
        vec3 source = texture2D( uC, vAt ).rgb;
        gl_FragColor = vec4( texture2D( uA, vAt ).rgb * uDay + texture2D( uB, vAt ).rgb * uLamp + source.r * uRed + source.g * uGreen + source.b * uBlue, 1.0 );
      }`,
  });
  private readonly quad = new Mesh(new PlaneGeometry(2, 2), this.material);
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private last: { maps: WebGLRenderTarget[]; weights: number[] } | null = null;

  constructor() {
    this.target.texture.mapping = CubeUVReflectionMapping;
    this.quad.frustumCulled = false;
  }

  /** exact 가 아니면 눈에 띄게 바뀌었을 때만 섞음 */
  mix(gl: WebGLRenderer, maps: WebGLRenderTarget[], colors: Color[], exact: boolean) {
    const weights = colors.flatMap((c) => [c.r, c.g, c.b]);
    const same = this.last?.maps === maps && this.last.weights.every((v, i) => Math.abs(v - weights[i]) <= (exact ? 1e-5 : VISIBLE * Math.max(v, 0.1)));
    if (same) return;
    this.last = { maps, weights };
    const { width, height } = maps[0];
    this.target.setSize(width, height);
    const u = this.material.uniforms;
    ['uA', 'uB', 'uC'].forEach((k, i) => (u[k].value = (maps[i] ?? maps[0]).texture));
    ['uDay', 'uLamp', 'uRed', 'uGreen', 'uBlue'].forEach((k, i) => (u[k].value as Color).copy(colors[i] ?? BLACK));
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.render(this.quad, this.camera);
    gl.setRenderTarget(before);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}

let held = false;
/** 재생 중 미리 그려 둔 그림을 쓰는 동안에는 지금 시각의 반사 환경이 화면에 쓰이지 않으므로 섞지 않음 */
export const holdEnvironment = (on: boolean) => void (held = on);

/** 입력이 SETTLE 동안 그대로면 따라감 */
function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value === settled) return;
    const timer = window.setTimeout(() => setSettled(value), SETTLE);
    return () => window.clearTimeout(timer);
  }, [value, settled]);
  return settled;
}

const free = (maps?: WebGLRenderTarget[]) => maps?.forEach((m) => m.dispose());

/** 장면의 반사 환경을 지금 모습(전체뷰·실내뷰)과 시간에 맞춤. 세기는 SceneLighting 이 정함 */
export function useSceneEnvironment(inside: boolean) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const interior = useLayoutStore((s) => s.interior);
  const { color: light, cove } = useCeilingLight();
  const { floorId, wallId, floorColor, wallColor, accentWall } = interior;
  const look = useSettled(
    // 천장 조명 전원·스탠드처럼 굽는 것과 상관없는 설정은 빼고 비교
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useMemo((): RoomLook => ({ room, openings, interior, light, cove }), [room, openings, floorId, wallId, floorColor, wallColor, accentWall, light, cove]),
  );

  const baked = useRef<{ pmrem?: PMREMGenerator; mixer?: Mixer; studio?: WebGLRenderTarget; night?: WebGLRenderTarget; both?: WebGLRenderTarget[]; room?: WebGLRenderTarget[]; look?: RoomLook }>({});

  useDaylight(
    (d) => {
      const b = baked.current;
      if (held && scene.environment) return;
      b.pmrem ??= new PMREMGenerator(gl);
      b.mixer ??= new Mixer();
      const exact = !useDayClock.getState().playing;
      if (inside) {
        if (!b.room || b.look !== look) {
          free(b.room);
          b.room = bakeRoom(b.pmrem, look);
          b.look = look;
        }
        const { sun } = d;
        const night = sun.nightAmount;
        const day = Math.min(1, sun.windowIntensity / 5);
        const lit = d.level * (0.45 + 0.55 * night);
        const dark = 0.05 - 0.015 * night;
        const sky = new Color(sun.sky);
        // 벽과 원목 마루 사이를 여러 번 오간 빛은 창빛보다 조금 더 따뜻함
        const daylight = sky.clone().lerp(new Color('#ffffff'), 0.48).multiply(new Color('#fff8ee'));
        const patch = groundColor(look.interior).multiply(daylight).multiplyScalar(0.16 * day * sunPatch(sun, look.room, look.openings).amount);
        b.mixer.mix(
          gl,
          b.room,
          [
            daylight.clone().multiplyScalar(day + dark / 0.6),
            new Color(lit, lit, lit),
            sky.multiplyScalar(3.6 * day + 0.5 - 0.38 * night),
            new Color(LAMP_COLOR).multiplyScalar(5 * d.lamp),
            patch,
          ],
          exact,
        );
        scene.environment = b.mixer.target.texture;
        return;
      }
      const n = d.sun.nightAmount;
      if (n < 1) b.studio ??= bakeStudio(b.pmrem);
      if (n > 0) b.night ??= bakeNight(b.pmrem);
      if (n > 0 && n < 1 && b.studio && b.night) {
        b.both ??= [b.studio, b.night];
        b.mixer.mix(gl, b.both, [new Color(1 - n, 1 - n, 1 - n), new Color(n, n, n)], exact);
        scene.environment = b.mixer.target.texture;
      } else scene.environment = (n < 1 ? b.studio : b.night)?.texture ?? null;
    },
    [gl, scene, inside, look],
  );

  // 첫 화면에는 지금 시간대 것만 굽고, 나머지는 화면이 뜬 뒤 여유 있을 때 준비
  useEffect(() => {
    const b = baked.current;
    const timer = window.setTimeout(() => {
      if (!b.pmrem) return;
      b.studio ??= bakeStudio(b.pmrem);
      b.night ??= bakeNight(b.pmrem);
    }, 4000);
    return () => {
      window.clearTimeout(timer);
      scene.environment = null;
      free([b.studio, b.night].filter((t) => t !== undefined));
      free(b.room);
      b.mixer?.dispose();
      b.pmrem?.dispose();
      baked.current = {};
    };
  }, [gl, scene]);
}
