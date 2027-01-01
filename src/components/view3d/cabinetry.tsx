import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Vector2, type Material } from 'three';
import { Part } from './legs';
import { gapMat } from './materials';
import type { V3 } from './parts';
import { roundedRect } from './pieces';
import { Skin, clamp01, ease, lerp, smooth } from './skin';
import { join, loft, shaded } from './sweep';

/**
 * 수납장·선반을 실제 목공처럼 짜는 도구. 단위 m, 가구 가운데 바닥이 원점, 앞 = +z.
 * 두께가 있는 판재로 속이 빈 몸통을 짜고, 앞판은 본체보다 앞으로 내어 3mm 틈을 두고 달며, 틈 안쪽은 검게 비운다.
 * 칸 안쪽 구석과 틈의 그늘은 꼭짓점에 적어 두어(shaderTuning 6번) 후처리 없이도 깊어 보인다.
 */

/** 문짝·서랍 사이의 틈 */
export const SEAM = 0.003;
/** 판재 두께 · 앞판 두께 · 판재의 모서리를 깎은 폭 */
export const BOARD = 0.02;
const FRONT = 0.018;
const EDGE = 0.0016;
/** 걸레받이가 앞판보다 안으로 들어간 깊이 */
const TOE = 0.05;

export type Span = readonly [from: number, to: number];
export interface Box {
  x: Span;
  y: Span;
  z: Span;
}
type Shade = (p: V3, n: V3) => number;

export interface Board extends Box {
  /** 나뭇결이 흐르는 방향 */
  grain?: 'x' | 'y' | 'z';
  /** 모서리를 깎은 폭. 0 이면 각진 상자 */
  bevel?: number;
  /** 그늘이 변하는 자리 (축마다, 가구 좌표) */
  cuts?: readonly [xs: readonly number[], ys: readonly number[], zs: readonly number[]];
  /** 자리와 면의 방향마다의 그늘 */
  shade?: Shade;
  /** 칸의 눈금으로 나누지 않음 (그늘이 지지 않는 판) */
  plain?: boolean;
}

/* ---------- 칸 안쪽의 그늘 ---------- */

/** 트인 앞면과 직각인 면(선반·옆판)의 한 점에서 트인 쪽이 보이는 만큼. up = 칸의 높이, wide = 옆벽까지, far = 앞까지 */
const beside = (up: number, wide: number, far: number) => {
  const reach = Math.hypot(up, far);
  return (Math.atan2(wide, far) - (far / reach) * Math.atan2(wide, reach)) / (Math.PI * 2);
};
/** 트인 앞면과 마주 보는 면(뒤판)의 한 점에서 트인 쪽이 보이는 만큼 (네 귀로 나눈 한 조각) */
const ahead = (a: number, b: number, far: number) => {
  const [p, q] = [Math.hypot(far, a), Math.hypot(far, b)];
  return ((a / p) * Math.atan2(b, p) + (b / q) * Math.atan2(a, q)) / (Math.PI * 2);
};

const NEAR = 0.0004;
const within = (v: number, [a, b]: Span) => v > a - NEAR && v < b + NEAR;

/** 칸(앞이 트인 상자)의 안쪽 면이면 밖에서 드는 빛의 양(0~1), 아니면 null. 안에서 되튀는 빛도 셈 */
function daylight({ x, y, z }: Box, p: V3, n: V3): number | null {
  if (!within(p[0], x) || !within(p[1], y) || !within(p[2], z)) return null;
  const far = Math.max(0.0005, z[1] - p[2]);
  const [l, r, d, u] = [p[0] - x[0], x[1] - p[0], p[1] - y[0], y[1] - p[1]].map((v) => Math.max(0, v));
  let seen: number;
  if (n[0]) {
    if ((n[0] > 0 ? l : r) > NEAR) return null;
    seen = beside(x[1] - x[0], d, far) + beside(x[1] - x[0], u, far);
  } else if (n[1]) {
    if ((n[1] > 0 ? d : u) > NEAR) return null;
    seen = beside(y[1] - y[0], l, far) + beside(y[1] - y[0], r, far);
  } else {
    if (n[2] < 0 || p[2] - z[0] > NEAR) return null;
    seen = ahead(l, d, far) + ahead(r, d, far) + ahead(l, u, far) + ahead(r, u, far);
  }
  return seen / (1 - 0.5 * (1 - seen));
}

/* ---------- 판재 ---------- */

interface Rules {
  /** 앞이 트인 칸들. 칸 안쪽 면에는 구석으로 갈수록 그늘이 짐 */
  bays?: readonly Box[];
  /** 칸 안쪽 그늘의 세기 */
  deep?: number;
}

const SIGNS = [-1, 1] as const;

/** 판재 여러 장을 한 형상으로. 모서리를 얇게 깎고, 무늬는 판마다 다른 자리에서 결 방향으로 입힘 (무늬의 세로 = 결) */
export function boards(list: readonly Board[], { bays = [], deep = 0.86 }: Rules = {}): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const dim: number[] = [];
  const index: number[] = [];
  const lines = (['x', 'y', 'z'] as const).map((a) =>
    bays.flatMap((b) => {
      const [p, q] = b[a];
      const k = Math.min(0.05, (q - p) / 3);
      return [p, p + k, q - k, q];
    }),
  );
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));

  list.forEach((board, nth) => {
    const span = [board.x, board.y, board.z];
    const r = Math.min(board.bevel ?? EDGE, ...span.map(([p, q]) => (q - p) / 2 - 0.0001));
    const ticks = span.map(([p, q], a) => {
      const cuts = board.plain ? [] : [...(board.cuts?.[a] ?? []), ...lines[a]].filter((v) => v > p + r + 0.002 && v < q - r - 0.002).sort((m, n) => m - n);
      return [p + r, ...cuts.filter((v, i) => !i || v - cuts[i - 1] > 0.002), q - r];
    });
    const g = 'xyz'.indexOf(board.grain ?? 'y');
    const outer = (a: number, s: number) => span[a][s > 0 ? 1 : 0];
    const inner = (a: number, s: number) => outer(a, s) - s * r;
    /** face · s = 그늘을 읽을 면, skin = 무늬를 입힐 면 */
    const put = (p: V3, n: V3, face: number, s: number, skin = face) => {
      const v = skin === g ? (skin + 1) % 3 : g;
      const u = 3 - skin - v;
      const look: V3 = [0, 0, 0];
      look[face] = s;
      let light = 1;
      for (const b of bays) light = Math.min(light, daylight(b, p, look) ?? 1);
      position.push(...p);
      normal.push(...n);
      uv.push(p[u] + nth * 0.37, p[v] + nth * 0.61);
      dim.push(clamp01(Math.max((1 - light) * deep, board.shade?.(p, look) ?? 0)));
    };

    for (let a = 0; a < 3; a++) {
      const [b, c] = [(a + 1) % 3, (a + 2) % 3];
      const at = (pa: number, pb: number, pc: number): V3 => {
        const p: V3 = [0, 0, 0];
        p[a] = pa;
        p[b] = pb;
        p[c] = pc;
        return p;
      };
      for (const s of SIGNS) {
        const first = position.length / 3;
        const row = ticks[b].length;
        for (const q of ticks[c]) for (const p of ticks[b]) put(at(outer(a, s), p, q), at(s, 0, 0), a, s);
        for (let j = 1; j < ticks[c].length; j++) {
          for (let i = 1; i < row; i++) {
            const k = first + j * row + i;
            quad(k - row - 1, k - row, k, k - 1, s < 0);
          }
        }
        // 이 축과 다음 축 사이의 깎은 모서리
        if (r > 0) {
          for (const t of SIGNS) {
            const from = position.length / 3;
            const n = at(s * Math.SQRT1_2, t * Math.SQRT1_2, 0);
            for (const q of ticks[c]) {
              put(at(outer(a, s), inner(b, t), q), n, a, s);
              put(at(inner(a, s), outer(b, t), q), n, b, t, a);
            }
            for (let k = 1; k < ticks[c].length; k++) quad(from + k * 2 - 2, from + k * 2 - 1, from + k * 2 + 1, from + k * 2, s * t < 0);
          }
        }
      }
    }
    if (r <= 0) return;
    // 여덟 귀
    for (const sx of SIGNS) for (const sy of SIGNS) for (const sz of SIGNS) {
      const k = position.length / 3;
      const n: V3 = [sx / Math.sqrt(3), sy / Math.sqrt(3), sz / Math.sqrt(3)];
      put([outer(0, sx), inner(1, sy), inner(2, sz)], n, 0, sx);
      put([inner(0, sx), outer(1, sy), inner(2, sz)], n, 1, sy, 0);
      put([inner(0, sx), inner(1, sy), outer(2, sz)], n, 2, sz, 0);
      index.push(...(sx * sy * sz > 0 ? [k, k + 1, k + 2] : [k, k + 2, k + 1]));
    }
  });

  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  out.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  out.setAttribute('shade', new Float32BufferAttribute(dim, 1));
  out.setIndex(index);
  return out;
}

/** 안으로 들어간 걸레받이: 앞판 밑이라 위쪽일수록 어두움. front = 앞판의 앞면 */
export const toeKick = (x: Span, h: number, front: number, inset = TOE): Board => ({
  x,
  y: [0, h],
  z: [front - inset - 0.016, front - inset],
  grain: 'x',
  cuts: [[], [h * 0.5], []],
  shade: (p, n) => (n[1] ? 0 : lerp(0.34, 0.78, ease(0, h, p[1]))),
});

/* ---------- 앞판 ---------- */

/** 앞판 한 장의 자리. tight = 틈을 두고 이웃과 맞닿은 변 (l 왼쪽 · r 오른쪽 · b 아래 · t 위) */
export interface Panel {
  col: number;
  row: number;
  x: Span;
  y: Span;
  tight: string;
}

export const middle = ([a, b]: Span) => (a + b) / 2;
export const length = ([a, b]: Span) => b - a;

/** 한 구간을 비율대로 나눔. 사이마다 틈을 둠 */
export function share([from, to]: Span, parts: readonly number[], gap = SEAM): Span[] {
  const unit = (to - from - gap * (parts.length - 1)) / parts.reduce((a, b) => a + b, 0);
  let at = from;
  return parts.map((k) => {
    const s: Span = [at, at + k * unit];
    at = s[1] + gap;
    return s;
  });
}

/** 앞면을 칸칸이 나눔 (row 0 = 맨 위). rim = 둘레에서 틀이나 상판과 맞닿은 변 */
export function divide(x: Span, y: Span, cols: readonly number[], rows: readonly number[], rim = ''): Panel[] {
  const [xs, ys] = [share(x, cols), share(y, [...rows].reverse()).reverse()];
  return ys.flatMap((ry, row) =>
    xs.map((rx, col) => {
      const side = (name: string, last: boolean) => (!last || rim.includes(name) ? name : '');
      return { col, row, x: rx, y: ry, tight: side('l', col === 0) + side('r', col === xs.length - 1) + side('t', row === 0) + side('b', row === ys.length - 1) };
    }),
  );
}

/** 똑같이 n 칸 */
export const even = (n: number) => Array<number>(n).fill(1);

/** 본체를 덮는 앞판과 본체 사이의 틈. 옆에서 보면 두 모서리가 만나는 가는 골로 보임 */
const REST = 0.0006;
/** 본체가 끝나는 자리 (본체를 덮는 앞판일 때) */
export const behind = (face: number, t = FRONT) => face - t - REST;

/** 앞판 옆면의 그늘: 틈 쪽은 안으로 들어갈수록 깊게, 트인 쪽은 본체와 만나는 뒤끝만 */
const edgeShade = (tight: string, face: number, t: number, z: number, side: string) => (tight.includes(side) ? lerp(0.8, 0.97, clamp01((face - z) / 0.005)) : 0.4 * ease(0.01, 0, z - face + t));

/** 틈과 맞닿은 앞판의 가장자리에 번지는 그늘: 멀리서도 3mm 틈이 끊기지 않고 가는 골로 읽힘 */
const HALO = 0.01;
const halo = ({ x, y, tight }: Panel, px: number, py: number) => {
  const near = Math.min(tight.includes('l') ? px - x[0] : 1, tight.includes('r') ? x[1] - px : 1, tight.includes('b') ? py - y[0] : 1, tight.includes('t') ? y[1] - py : 1);
  return 0.6 * (1 - ease(0, HALO, near));
};

/** 앞판이 덮는 장의 옆판: 앞판과 만나는 앞끝이 어두움. from = 앞판이 시작되는 높이 (그 아래는 걸레받이 옆으로 드러난 발) */
export const gable = (x: Span, y: Span, back: number, front: number, from: number): Board => ({
  x,
  y,
  z: [back, front],
  cuts: [[], [from - 0.001, from + 0.004], [front - 0.014]],
  shade: (p) => (p[1] < from ? 0 : 0.4 * ease(front - 0.014, front - 0.001, p[2])),
});

interface FrontOptions {
  t?: number;
  grain?: 'x' | 'y';
  /** 위에서 내려오는 상판의 그늘: 세기와 닿는 길이 */
  dusk?: readonly [strength: number, reach: number];
}

/** 평평한 앞판. 앞면 모서리를 2mm 깎아 가는 빛줄기가 맺힘 */
export const flat = (panel: Panel, face: number, { t = FRONT, grain = 'y', dusk }: FrontOptions = {}): Board => {
  const { x, y, tight } = panel;
  const edges = ([a, b]: Span, first: string, last: string) => [...(tight.includes(first) ? [a + HALO] : []), ...(tight.includes(last) ? [b - HALO] : [])];
  return {
    x,
    y,
    z: [face - t, face],
    grain,
    bevel: 0.002,
    cuts: [edges(x, 'l', 'r'), [...edges(y, 'b', 't'), ...(dusk ? [y[1] - dusk[1]] : [])], [face - 0.007, face - t + 0.01]],
    shade: (p, n) => {
      if (n[2] > 0) return Math.max(halo(panel, p[0], p[1]), dusk ? dusk[0] * (1 - ease(0, dusk[1], y[1] - p[1])) : 0);
      return n[2] ? 1 : edgeShade(tight, face, t, p[2], n[0] < 0 ? 'l' : n[0] > 0 ? 'r' : n[1] < 0 ? 'b' : 't');
    },
  };
};

/** 슬림 셰이커 문: 좁은 울거미 안으로 얇은 알판이 한 단 들어간 문짝. rim = 울거미 폭, sink = 알판이 들어간 깊이 */
export function shaker({ x, y, tight }: Panel, face: number, { t = FRONT, rim = 0.052, sink = 0.006 } = {}): BufferGeometry {
  const skin = new Skin();
  // 바깥에서 안으로: [들어온 거리, 앞면에서의 깊이, 그늘]. 처음 다섯 줄은 옆면, 여섯째는 틈과 맞닿은 가장자리라 그늘을 따로 구함
  const rings = [[0.002, t, 1], [0, t - 0.002, 1], [0, t - 0.008, 1], [0, 0.007, 1], [0, 0.002, 1], [0.002, 0, 0], [HALO, 0, 0], [rim, 0, 0], [rim + 0.0003, sink, 0.34], [rim + 0.03, sink, 0.05]] as const;
  const corner = (k: number, inset: number): readonly [number, number] => [x[k === 1 || k === 2 ? 1 : 0] + (k === 1 || k === 2 ? -inset : inset), y[k > 1 ? 1 : 0] + (k > 1 ? -inset : inset)];
  for (let j = 1; j < rings.length; j++) {
    for (let k = 0; k < 4; k++) {
      // k = 아래 · 오른쪽 · 위 · 왼쪽
      const side = 'brtl'[k];
      const level = k % 2 === 0 && j > 4 && j < 9;
      skin.grid(
        1,
        1,
        (i, n) => {
          const [inset, sunk, dim] = rings[j - 1 + n];
          const [px, py] = corner((k + i) % 4, inset);
          const at = j - 1 + n;
          const s = at > 5 ? dim : at === 5 ? (tight.includes(side) ? 0.54 : 0) : edgeShade(tight, face, t, face - sunk, side);
          return [px, py, face - sunk, level ? py : px, level ? px : py, s];
        },
        true,
      );
    }
  }
  const inset = rings[rings.length - 1][0];
  skin.grid(1, 1, (i, j) => [i ? x[1] - inset : x[0] + inset, j ? y[1] - inset : y[0] + inset, face - sink, i ? x[1] - inset : x[0] + inset, j ? y[1] - inset : y[0] + inset, 0.05], true);
  return skin.build(0.95, false);
}

/** 세로 골이 이어지는 템바 문: 반원 살이 나란히 서고 살 사이마다 그늘이 맺힘 */
export function fluted({ x, y }: Panel, face: number, { t = FRONT, pitch = 0.021, deep = 0.006 } = {}): BufferGeometry {
  const n = Math.max(4, Math.round(length(x) / pitch));
  const p = length(x) / n;
  const across = [-1, -0.82, -0.45, 0, 0.45, 0.82];
  const line = [...Array.from({ length: n }, (_, k) => across.map((u) => [k, u] as const)).flat(), [n - 1, 1] as const].map(([k, u]) => ({
    x: x[0] + (k + 0.5 + u / 2) * p,
    z: face - deep * (1 - Math.sqrt(1 - (0.97 * u) ** 2)),
    dim: Math.abs(u) > 0.9 ? 0.82 : Math.abs(u) > 0.7 ? 0.28 : 0,
  }));
  const [low, high] = y;
  const rows = [low, low + 0.02, high - 0.03, high - 0.004, high];
  const skin = new Skin().grid(
    line.length - 1,
    rows.length - 1,
    (i, j) => [line[i].x, rows[j], line[i].z, line[i].x, rows[j], Math.max(line[i].dim, j === 0 || j === rows.length - 1 ? 0.5 : j === 3 ? 0.36 : 0)],
    true,
  );
  // 위에서 내려다보이는 살의 윗면과 양 옆면
  skin.grid(line.length - 1, 1, (i, j) => [line[i].x, high, j ? line[i].z : face - t, line[i].x, j ? line[i].z : face - t, j ? 0.3 : 0.9]);
  for (const s of [0, 1]) skin.grid(1, 1, (i, j) => [x[s], y[j], face - (i ? t : deep), i ? t : deep, y[j], i ? 0.95 : 0.7], !s);
  return skin.build(0.6, false);
}

/** 틈 바닥의 검은 면이 앞판 뒤로 겹친 폭. 틈에서만 보이고, 앞판의 다른 모서리 뒤에는 두지 않아 멀리서도 비치지 않음 */
const LAP = 0.004;

/** 앞판 사이 틈의 검은 바닥. sunk = 앞판의 앞면에서 바닥까지의 깊이, frame = 앞판들을 두른 틀과의 틈도 채움 */
export function Recess({ panels, face, sunk = 0.0034, frame = false }: { panels: readonly Panel[]; face: number; sunk?: number; frame?: boolean }) {
  const z = face - sunk;
  /** 한 방향의 틈들 (끊긴 자리와, 틀이 있으면 양 끝) */
  const gaps = (spans: readonly Span[]): Span[] => {
    const list = spans.filter(([a], i) => spans.findIndex(([b]) => Math.abs(a - b) < 0.0005) === i).sort((p, q) => p[0] - q[0]);
    const [first, last] = [list[0][0], list[list.length - 1][1]];
    const between = list.slice(1).map(([to], i): Span => [list[i][1] - LAP, to + LAP]);
    return frame ? [[first - SEAM, first + LAP], ...between, [last - LAP, last + SEAM]] : between;
  };
  const [xs, ys] = [panels.map((p) => p.x), panels.map((p) => p.y)];
  const reach = (spans: readonly Span[]): Span => [Math.min(...spans.map(([a]) => a)) - (frame ? SEAM : 0), Math.max(...spans.map(([, b]) => b)) + (frame ? SEAM : 0)];
  const strips = [...gaps(xs).map((x) => [x, reach(ys)] as const), ...gaps(ys).map((y) => [reach(xs), y] as const)];
  if (!strips.length) return null;
  return (
    <Part
      id={`recess|${strips.flat(2).join()}|${z}`}
      make={() => strips.reduce((skin, [x, y]) => skin.grid(1, 1, (i, j) => [x[i], y[j], z, x[i], y[j]], true), new Skin()).build()}
      material={gapMat()}
    />
  );
}

/* ---------- 손잡이 ---------- */

/** 슬림 바 손잡이: 귀를 굴린 납작한 봉 + 앞판에서 띄우는 고정 다리 둘. 원점 = 앞판의 앞면, reach = 앞으로 나온 거리 */
export function BarHandle({ len, upright = false, at, reach = 0.024, material }: { len: number; upright?: boolean; at: V3; reach?: number; material: Material }) {
  return (
    <Part
      id={`bar|${len}|${reach}`}
      make={() => {
        const [wide, thick, tip] = [0.011, 0.007, 0.0016];
        const ring = (y: number, k: number) => roundedRect(wide - k, thick - k, 0.0024, 2).map(([x, z]): V3 => [x, y, z + reach - thick / 2]);
        const bar = loft([ring(-len / 2, tip * 1.4), ring(tip - len / 2, 0), ring(len / 2 - tip, 0), ring(len / 2, tip * 1.4)], { metal: true, crease: 0.72 });
        const post = (y: number) => loft([0, reach - thick * 0.7].map((z) => Array.from({ length: 8 }, (_, i): V3 => [Math.cos((i * Math.PI) / 4) * 0.0036, y + Math.sin((i * Math.PI) / 4) * 0.0036, z])), { metal: true, open: 'both', shade: (p) => 0.55 * (1 - ease(0, 0.01, p[2])) });
        const foot = len / 2 - Math.min(0.045, len * 0.16);
        return join([bar, post(-foot), post(foot)]);
      }}
      position={at}
      rotation={upright ? undefined : [0, 0, Math.PI / 2]}
      material={material}
    />
  );
}

/** 깎아 만든 원형 노브: 얇은 받침 + 잘록한 목 + 납작한 머리. 원점 = 앞판의 앞면 */
export function RoundKnob({ at, r = 0.0145, reach = 0.022, material }: { at: V3; r?: number; reach?: number; material: Material }) {
  return (
    <Part
      id={`knob|${r}|${reach}`}
      make={() => {
        const line = [[r * 0.66, 0], [r * 0.66, 0.0012], [r * 0.4, 0.0026], [r * 0.36, reach * 0.5], [r * 0.9, reach * 0.66], [r, reach * 0.74], [r, reach * 0.9], [r * 0.9, reach], [0, reach]];
        const g = smooth(new LatheGeometry(line.map(([x, y]) => new Vector2(x, y)), 18), 0.74);
        return shaded(g, (_, y) => 0.6 * (1 - ease(0, reach * 0.6, y)));
      }}
      position={at}
      rotation={[Math.PI / 2, 0, 0]}
      material={material}
    />
  );
}

/** 엣지 손잡이: 앞판의 윗변을 감싸고 앞으로 나와 아래로 접힌 얇은 금속판. 원점 = 윗변과 앞면이 만나는 모서리의 가운데 */
export function EdgePull({ len, at, reach = 0.016, material }: { len: number; at: V3; reach?: number; material: Material }) {
  return (
    <Part
      id={`edge|${len}|${reach}`}
      make={() => {
        // 옆에서 본 단면: [앞으로, 위로]
        const line = [[-0.008, 0.0004], [-0.008, 0.002], [reach - 0.003, 0.002], [reach - 0.0006, 0.001], [reach, -0.0012], [reach, -0.01], [reach - 0.0018, -0.01], [reach - 0.0018, -0.0016], [reach - 0.0032, 0.0004]];
        const slice = (x: number) => line.map(([z, y]): V3 => [x, y, z]);
        return loft([slice(-len / 2), slice(len / 2)], { metal: true, crease: 0.8, round: false });
      }}
      position={at}
      material={material}
    />
  );
}
