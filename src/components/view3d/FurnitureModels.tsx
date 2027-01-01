import { memo, useEffect, useMemo } from 'react';
import { ClampToEdgeWrapping, MeshBasicMaterial } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { bookshelfColumns, wardrobeDoorCount } from '../../lib/furnitureSize';
import { createTexture, edgeFadeTexture, rng, seedOf } from '../../lib/textures';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { Bed } from './BedModels';
import { CATALOG_MODELS } from './CatalogModels';
import { M } from './coords';
import { BarPull, Fronts, Knob, Plinth, REVEAL, TaperLegs, brass } from './joinery';
import { boardMat, ceramicMat, metalMat, paintMat, woodMat } from './materials';
import { Merged } from './Merged';
import { RBox, type V3 } from './parts';
import { Flat, Turned, Vase } from './pieces';
import { OfficeChair } from './OfficeChair';
import { PLANT_HEIGHT, PLANT_REACH, Plant } from './Plant';
import { Desk } from './TableModels';

/**
 * 가구 상세 모델. 로컬 좌표: 중심 바닥 원점, 폭 = x, 깊이 = z, 앞(사용자 쪽) = +z.
 * 책상·의자에 앉은 사람은 -z 를 바라보고, 침대 머리맡은 -z.
 */

interface SizeProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색. 없으면 종류별 기본 색. 무늬(나뭇결·직조)와 요철은 그대로 두고 색만 곱함 */
  tint?: string;
}

interface ModelProps extends Pick<Furniture, 'isOn' | 'lightTone'> {
  type: FurnitureType;
  w: number;
  d: number;
  h: number;
  seed: string;
  color?: string;
  plantStyle?: PlantStyle;
}

/* ---------- 옷장 ---------- */

/**
 * 붙박이장처럼 평평한 민무늬 옷장: 옆판 사이에 문짝을 틈을 두고 나란히 달고, 위는 얇은 상판, 아래는 안으로 들어간 걸레받이.
 * 장식 대신 틈의 그늘선과 모서리의 가는 하이라이트로 문짝을 나눔
 */
function Wardrobe({ w, d, h, tint }: SizeProps) {
  const { color, accent } = FURNITURE_CATALOG.wardrobe;
  const body = boardMat(tint ?? color, true);
  const steel = metalMat(accent);
  const [topT, kick, doorT] = [0.024, 0.07, 0.02];
  const front = d / 2 - doorT - 0.004;
  const dh = h - topT - kick - REVEAL * 2;
  // 세로 슬림 손잡이: 문 높이에 비례하되 45~90cm
  const barH = Math.min(0.9, Math.max(0.45, dh * 0.42));
  // 폭에 따라 1~3문. 문짝 폭은 늘 실제 비율 유지
  const n = wardrobeDoorCount(w * 100);

  return (
    <>
      <Plinth w={w} d={d} h={kick} inset={0.075} material={paintMat(tint ? toneColor(tint, -0.4) : '#8b857c', 0.8)} />
      <RBox args={[w, h - kick - topT, d / 2 + front]} radius={0.004} position={[0, kick + (h - kick - topT) / 2, (front - d / 2) / 2]} material={body} />
      <RBox args={[w, topT, d]} radius={0.006} position={[0, h - topT / 2, 0]} material={boardMat(tint ?? color)} />
      <Fronts overlay w={w - 0.006} h={dh} cols={n} y={kick + REVEAL + dh / 2} z={d / 2} t={doorT} material={body}>
        {/* 손잡이는 이웃 문과 맞닿는 쪽 (1문은 오른쪽) */}
        {({ col, w: dw }) => <BarPull upright len={barH} position={[(col === n - 1 && n > 1 ? -1 : 1) * (dw / 2 - 0.045), 0]} reach={0.024} material={steel} />}
      </Fronts>
    </>
  );
}

/* ---------- 협탁 ---------- */
function Nightstand({ w, d, h, tint }: SizeProps) {
  const color = tint ?? FURNITURE_CATALOG.nightstand.color;
  const accent = tint ? toneColor(tint, 0.3) : FURNITURE_CATALOG.nightstand.accent;
  const legH = 0.09;
  const topT = 0.022;
  const bodyH = h - legH - topT;
  // 높이에 따라 서랍 1~3단 (서랍 한 칸은 늘 10~22cm 정도)
  const drawers = bodyH < 0.2 ? 1 : bodyH > 0.48 ? 3 : 2;
  const zone = bodyH - 0.026;

  return (
    <>
      <TaperLegs x={w / 2 - 0.05} z={d / 2 - 0.05} h={legH + 0.004} r={0.017} splay={0.008} color="#7a5534" />
      {/* 옆판·밑판이 서랍을 1cm 폭으로 두른 상자 */}
      <RBox args={[w - 0.004, bodyH, d - 0.018]} radius={0.007} position={[0, legH + bodyH / 2, -0.009]} material={woodMat(color, true)} />
      <RBox args={[w, topT, d]} radius={0.0095} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      <Fronts w={w - 0.032} h={zone} rows={drawers} y={legH + 0.013 + zone / 2} z={d / 2 - 0.004} t={0.016} material={woodMat(accent)}>
        {() => <Knob r={0.013} material={brass()} />}
      </Fronts>
      {/* 협탁 위 작은 책 (상판이 충분히 넓을 때만) */}
      {w >= 0.36 && d >= 0.34 && (
        <RBox args={[0.12, 0.022, 0.16]} radius={0.003} position={[w * 0.2, h + 0.011, d * 0.12]} rotation={[0, -0.25, 0]} material={paintMat('#2f4858', 0.6)} />
      )}
    </>
  );
}

/** 책등 색: 채도를 낮춘 베이지·테라코타·세이지·네이비·아이보리 */
const BOOK_COLORS = ['#d8c6aa', '#c17f61', '#93a28a', '#38475f', '#efe7d8', '#b99f80', '#6f7f73', '#d6ab92', '#5a6b83', '#e2d6c0', '#9d6d55', '#aab5b1'];
const PAPER = '#f3ecdd';

interface BookPiece {
  kind: 'book';
  /** 책 가운데 */
  pos: V3;
  /** 두께 · 키 · 책등에서 책배까지 */
  size: V3;
  /** 기댄 각도. 눕힌 책은 90° */
  lean: number;
  color: string;
  /** 책등의 제목 띠 색 */
  band?: string;
}
interface DecoPiece {
  kind: 'vase' | 'bowl' | 'plant';
  pos: V3;
  color: string;
  seed: number;
  /** 소품이 놓이는 빈칸의 폭 */
  room: number;
}

const mm = (v: number, step = 2) => Math.round((v * 1000) / step) * (step / 1000);

/** 양장본 한 권: 모서리를 깎은 표지 + 윗면에 보이는 속지 + 책등의 띠 */
function Book({ pos, size: [t, h, d], lean, color, band }: BookPiece) {
  return (
    <group position={pos} rotation={[0, 0, lean]}>
      <RBox args={[t, h, d]} radius={0.0018} material={paintMat(color, 0.72)} />
      <Flat w={t - 0.005} h={d - 0.007} position={[0, h / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat(PAPER, 0.9)} receiveShadow />
      {band && <Flat w={t - 0.0036} h={0.014} position={[0, h * 0.27, d / 2 + 0.0007]} material={paintMat(band, 0.6)} receiveShadow />}
    </group>
  );
}

/* ---------- 책장 ---------- */
function Bookshelf({ w, d, h, tint, seed }: SizeProps & { seed: string }) {
  const color = tint ?? FURNITURE_CATALOG.bookshelf.color;
  const side = 0.022;
  const shelfT = 0.022;
  const baseH = 0.06;
  const topT = 0.025;
  const innerW = w - side * 2;
  const gaps = Math.max(3, Math.round((h - baseH - topT) / 0.34));
  const gap = (h - baseH - topT) / gaps;
  // 넓은 책장은 약 70cm마다 세로 칸막이 (선반이 한 판으로 길게 늘어나 처져 보이지 않게)
  const cols = bookshelfColumns(w * 100);
  const colW = (innerW - (cols - 1) * side) / cols;

  const pieces = useMemo(() => {
    const rand = rng(seedOf(seed));
    const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
    const out: (BookPiece | DecoPiece)[] = [];
    const front = d / 2 - 0.022;
    const clear = gap - shelfT;
    /** 책 한 권의 두께·키·깊이와 색. 책마다 다르고, 가끔 같은 전집이 이어짐 */
    const make = (): Pick<BookPiece, 'size' | 'color' | 'band'> => ({
      size: [mm(0.014 + rand() ** 1.6 * 0.03), mm(clear * (0.56 + rand() * 0.34), 5), mm(d * (0.58 + rand() * 0.2), 5)],
      color: pick(BOOK_COLORS),
      band: rand() > 0.55 ? pick(['#efe7d8', '#c9a86a', '#38475f']) : undefined,
    });
    for (let c = 0; c < cols; c++) {
      const L = -w / 2 + side + c * (colW + side);
      for (let k = 0; k < gaps; k++) {
        const y0 = baseH + k * gap + shelfT;
        // 책은 한쪽 벽에 붙여 꽂고, 반대쪽은 비워 소품을 둠. dir = 책이 늘어서는 쪽
        const dir = rand() > 0.5 ? 1 : -1;
        const from = dir > 0 ? L + 0.004 : L + colW - 0.004;
        const fill = colW * (0.46 + rand() * 0.24);
        let run = 0;
        let left = 0;
        let book = make();
        while (run < fill) {
          if (left <= 0) {
            book = make();
            left = rand() > 0.78 ? 2 + Math.floor(rand() * 3) : 1;
          }
          left--;
          const [t, bh, bd] = book.size;
          if (run + t > colW - 0.02) break;
          // 앞줄은 가지런하되 책마다 조금씩 들고 남
          out.push({ kind: 'book', ...book, lean: 0, pos: [from + dir * (run + t / 2), y0 + bh / 2, front - bd / 2 - mm(rand() * 0.008)] });
          run += t + 0.0012;
        }
        // 끝의 한두 권은 옆 책에 비스듬히 기댐: 윗모서리가 옆 책에 닿고 아랫모서리(foot)가 선반을 디딤
        const leaning = rand() > 0.3 ? (rand() > 0.6 ? 2 : 1) : 0;
        const a = 0.15 + rand() * 0.1;
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        let foot = 0;
        for (let i = 0; i < leaning; i++) {
          const b = make();
          const [t, , bd] = b.size;
          const bh = Math.min(b.size[1], mm(clear * 0.76, 5));
          if (!i) foot = run + bh * sin;
          if (foot + t * cos > colW - 0.03) break;
          out.push({ kind: 'book', ...b, size: [t, bh, bd], lean: dir * a, pos: [from + dir * (foot + (t * cos - bh * sin) / 2), y0 + (bh * cos + t * sin) / 2, front - bd / 2] });
          run = foot + t * cos;
          foot += t / cos + 0.001;
        }
        const free = colW - run - 0.03;
        if (free < 0.1) continue;
        const cx = from + dir * (run + 0.015 + free / 2);
        const seedOfPiece = Math.floor(rand() * 1e6);
        // 빈 쪽: 눕혀 쌓은 책 위의 작은 그릇, 또는 화병·화분
        if (free > 0.17 && rand() > 0.5) {
          let y = y0;
          const n = 2 + Math.floor(rand() * 2);
          const long = Math.min(0.2, free - 0.01);
          for (let i = 0; i < n; i++) {
            const t = mm(0.02 + rand() * 0.014);
            const len = mm(long * (1 - i * 0.07), 5);
            out.push({ kind: 'book', color: pick(BOOK_COLORS), size: [t, len, mm(d * (0.62 - i * 0.05), 5)], lean: Math.PI / 2, pos: [cx + (rand() - 0.5) * 0.008, y + t / 2, front - d * 0.34] });
            y += t;
          }
          if (clear - (y - y0) > 0.09) out.push({ kind: 'bowl', pos: [cx, y, front - d * 0.34], color: pick(['#e9e4dc', '#c58b5a', '#93a28a']), seed: seedOfPiece, room: free });
        } else {
          // 화분은 잎이 옆판을 뚫지 않을 만큼 넓은 칸에만
          out.push({ kind: clear > 0.24 && rand() > 0.45 && free > 0.17 ? 'plant' : 'vase', pos: [cx, y0, 0], color: pick(['#e9e4dc', '#c17f61', '#93a28a', '#38475f']), seed: seedOfPiece, room: free });
        }
      }
    }
    return out;
  }, [seed, gaps, gap, cols, colW, w, d]);

  const wood = woodMat(color, true);
  // 선반 안쪽 깊이 음영: 위 선반 바로 아래와 양옆 구석이 가장 어둡게
  const shade = useMemo(() => {
    const map = createTexture(edgeFadeTexture());
    map.wrapT = ClampToEdgeWrapping;
    const [back, side] = [0.75, 0.4].map((opacity) => {
      const m = new MeshBasicMaterial({ color: '#140e08', alphaMap: map, transparent: true, opacity, depthWrite: false });
      m.userData.merge = true; // 칸마다 떨어져 있어 한꺼번에 그려도 순서 문제가 없음
      return m;
    });
    return { map, back, side };
  }, []);
  useEffect(() => () => Object.values(shade).forEach((o) => o.dispose()), [shade]);
  const cells = Array.from({ length: cols * gaps }, (_, i) => ({
    x: -w / 2 + side + (i % cols) * (colW + side) + colW / 2,
    y: baseH + Math.floor(i / cols) * gap + shelfT,
  }));
  const clear = gap - shelfT;
  const backZ = -d / 2 + 0.0095;
  const innerD = d - 0.02;
  return (
    <>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[side, h - topT, d - 0.004]} radius={0.004} position={[s * (w / 2 - side / 2), (h - topT) / 2, -0.002]} material={wood} />
      ))}
      <RBox args={[w, topT, d]} radius={0.007} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      {/* 안으로 들어간 걸레받이 */}
      <RBox args={[innerW, baseH, d - 0.04]} radius={0.004} position={[0, baseH / 2, -0.018]} material={woodMat(tint ? toneColor(tint, -0.18) : '#b39d7d')} />
      <RBox args={[innerW, h - baseH - topT, 0.008]} radius={0.003} position={[0, baseH + (h - baseH - topT) / 2, -d / 2 + 0.004]} material={woodMat(tint ? toneColor(tint, -0.08) : '#c9b593', true)} />
      {Array.from({ length: gaps }, (_, k) => (
        <RBox key={k} args={[innerW, shelfT, d - 0.012]} radius={0.004} position={[0, baseH + k * gap + shelfT / 2, 0]} material={woodMat(color)} />
      ))}
      {Array.from({ length: cols - 1 }, (_, c) => (
        <RBox
          key={`div${c}`}
          args={[side, h - baseH - topT, d - 0.012]}
          radius={0.004}
          position={[-w / 2 + side + (c + 1) * (colW + side) - side / 2, baseH + (h - baseH - topT) / 2, 0]}
          material={wood}
        />
      ))}
      {cells.map(({ x, y }, i) => (
        <group key={`shade${i}`} position={[x, y, 0]}>
          <Flat w={colW} h={clear} position={[0, clear / 2, backZ]} material={shade.back} renderOrder={1} />
          {[-1, 1].map((s) => (
            <Flat key={s} w={clear} h={innerD} position={[s * (colW / 2 - 0.0008), clear / 2, 0]} rotation={[0, (-s * Math.PI) / 2, (s * Math.PI) / 2]} material={shade.side} renderOrder={1} />
          ))}
        </group>
      ))}
      {pieces.map((p, i) => {
        if (p.kind === 'book') return <Book key={i} {...p} />;
        if (p.kind === 'plant')
          return (
            <group key={i} position={p.pos}>
              <Plant seed={p.seed} scale={Math.min(0.36, clear / (PLANT_HEIGHT + 0.08), (p.room / 2 + 0.012) / PLANT_REACH, d / 2 / PLANT_REACH)} potColor={p.color} />
            </group>
          );
        if (p.kind === 'vase') return <Vase key={i} body={[[0.028, 0], [0.0445, 0.045], [0.035, 0.092], [0.017, 0.122], [0.021, 0.144]]} position={p.pos} material={ceramicMat(p.color)} />;
        return <Turned key={i} profile={[[0, 0], [0.018, 0], [0.02, 0.005], [0.038, 0.022], [0.045, 0.043], [0.0425, 0.043], [0.035, 0.024], [0.016, 0.0085], [0, 0.007]]} position={p.pos} material={ceramicMat(p.color)} />;
      })}
    </>
  );
}

/** 타입별 모델. 종류·크기·색이 같으면 다시 만들지 않아 드래그 중에도 가볍다. */
export const FurnitureModel = memo(function FurnitureModel({ type, w, d, h, seed, color, plantStyle, isOn, lightTone }: ModelProps) {
  const size = { w: M(w), d: M(d), h: M(h), tint: color };
  return <Merged>{modelOf(type, size, seed, { plantStyle, isOn, lightTone })}</Merged>;
});

function modelOf(type: FurnitureType, size: SizeProps, seed: string, more: Pick<ModelProps, 'plantStyle' | 'isOn' | 'lightTone'>) {
  switch (type) {
    case 'bed':
      return <Bed {...size} />;
    case 'desk':
      return <Desk {...size} />;
    case 'chair':
      return <OfficeChair {...size} />;
    case 'wardrobe':
      return <Wardrobe {...size} />;
    case 'nightstand':
      return <Nightstand {...size} />;
    case 'bookshelf':
      return <Bookshelf {...size} seed={seed} />;
    default: {
      const Model = CATALOG_MODELS[type];
      return <Model {...size} {...more} />;
    }
  }
}
