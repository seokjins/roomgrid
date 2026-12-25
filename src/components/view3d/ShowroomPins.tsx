import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Vector3 } from 'three';
import { isFloorDecor } from '../../data/furnitureCatalog';
import { useShowroomItems, type ShowroomItem } from '../../hooks/useShowroomItems';
import { offWall } from '../../lib/interiorView';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { itemName } from '../../utils/affiliateMatcher';
import type { Furniture, Room, WallFrame } from '../../types/layout';
import { AffiliateDisclosure } from '../AffiliateDisclosure';
import { KeywordCopy, ProductActions } from '../shopping/ProductParts';
import { FLOOR_Y, M, toWorld } from './coords';

/** 3D 화면 위에 겹친 핀과 상품 창. 위치는 PinProjector 가 매 프레임 직접 옮김 (React 렌더 없음) */
interface PinBoard {
  pins: Map<string, { el: HTMLElement; at: Vector3 }>;
  card: { el: HTMLElement; anchor: string; at: Vector3 } | null;
}

export const usePinBoard = () => useRef<PinBoard>({ pins: new Map(), card: null });
type BoardRef = MutableRefObject<PinBoard>;

/** 핀끼리 이보다 가까우면 서로 밀어냄 (px) */
const GAP = 38;
/** 화면 가장자리 여백 (px) */
const EDGE = 8;

/** 실내뷰에서 위아래 조작 버튼이 놓이는 높이 (px): 핀이 버튼을 가리지 않게 숨김 */
const CONTROLS = 76;

const _v = new Vector3();

/** Canvas 안에서 핀의 3D 자리를 화면 좌표로 옮김 */
export function PinProjector({ board }: { board: BoardRef }) {
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const { pins, card } = board.current;
    const edge = useUiStore.getState().inside ? CONTROLS : 0;
    const spots: { id: string; el: HTMLElement; x: number; y: number }[] = [];
    pins.forEach(({ el, at }, id) => {
      _v.copy(at).project(camera);
      const y = ((1 - _v.y) / 2) * size.height;
      if (_v.z > 1 || Math.abs(_v.x) > 0.98 || Math.abs(_v.y) > 0.98 || y < edge || y > size.height - edge) el.style.visibility = 'hidden';
      else spots.push({ id, el, x: ((_v.x + 1) / 2) * size.width, y });
    });
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < spots.length; i++) {
        for (let j = i + 1; j < spots.length; j++) {
          const [a, b] = [spots[i], spots[j]];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          const push = (GAP - d) / 2;
          const [ux, uy] = d > 0.01 ? [dx / d, dy / d] : [1, 0];
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
    for (const s of spots) {
      s.el.style.visibility = 'visible';
      s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    if (!card) return;
    // 상품 창: 핀(숨겼으면 가구 자리) 위, 자리가 없으면 아래. 화면 밖이면 아래쪽 가운데
    const { el } = card;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    let pin: { x: number; y: number } | undefined = spots.find((s) => s.id === card.anchor);
    let gap = 26;
    if (!pins.has(card.anchor)) {
      gap = 8;
      _v.copy(card.at).project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1) pin = { x: ((_v.x + 1) / 2) * size.width, y: ((1 - _v.y) / 2) * size.height };
    }
    const x = pin ? pin.x - w / 2 : (size.width - w) / 2;
    const above = pin ? pin.y - h - gap : size.height - h - EDGE;
    const y = pin && above < EDGE ? pin.y + gap : above;
    const clamp = (v: number, room: number) => Math.max(EDGE, Math.min(room - EDGE, v));
    el.style.transform = `translate(${clamp(x, size.width - w).toFixed(1)}px, ${clamp(y, size.height - h).toFixed(1)}px)`;
    el.style.opacity = '1';
  });
  return null;
}

/** 핀을 꽂을 자리: 낮은 가구는 윗면 바로 위, 키 큰 가구는 몸통 가운데, 러그는 탁자에 가리지 않는 앞쪽 모서리, 액자는 그림 가운데 */
function pinSpot(item: ShowroomItem, room: Room, frames: readonly WallFrame[]): Vector3 {
  const f: Furniture | undefined = item.furniture;
  if (f) {
    const [x, z] = toWorld(f.x, f.y, room);
    if (isFloorDecor(f.type)) return new Vector3(x + M(f.w) * 0.3, FLOOR_Y + 0.03, z + M(f.d) * 0.3);
    return new Vector3(x, FLOOR_Y + M(f.h > 110 ? f.h * 0.62 : f.h + 6), z);
  }
  const frame = frames.find((w) => w.id === item.anchor) ?? frames[0];
  const { x, z } = offWall(frame.wall, frame.offset + frame.width / 2, 0.04, room);
  return new Vector3(x, FLOOR_Y + M(frame.mountHeight + frame.height / 2), z);
}

/** 핀을 숨겼을 때 상품 창이 가리키는 자리: 고른 것이 가려지지 않게 맨 위 */
function topSpot(item: ShowroomItem, room: Room, frames: readonly WallFrame[]): Vector3 {
  const frame = frames.find((w) => w.id === item.anchor);
  const spot = pinSpot(item, room, frames);
  return spot.setY(FLOOR_Y + M(item.furniture ? item.furniture.h : frame ? frame.mountHeight + frame.height : 0));
}

function Pin({ board, item, at, active, onOpen }: { board: BoardRef; item: ShowroomItem; at: Vector3; active: boolean; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    const { pins } = board.current;
    if (el) pins.set(item.anchor, { el, at });
    return () => void pins.delete(item.anchor);
  }, [board, item.anchor, at]);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${itemName(item)} 상품 보기`}
      aria-expanded={active}
      onClick={onOpen}
      data-pin={item.type}
      style={{ visibility: 'hidden' }}
      className="group pointer-events-auto absolute left-0 top-0 grid h-10 w-10 place-items-center rounded-full outline-none"
    >
      <span
        className={`grid h-7 w-7 place-items-center rounded-full border-2 border-white text-lg font-bold leading-none shadow-md transition group-hover:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-indigo-300 ${
          active ? 'bg-slate-900 text-white' : 'bg-indigo-600 text-white'
        }`}
      >
        +
      </span>
    </button>
  );
}

function ProductCard({ board, item, at, loading, roomSize, onClose }: { board: BoardRef; item: ShowroomItem; at: Vector3; loading: boolean; roomSize: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { product } = item;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const b = board.current;
    b.card = { el, anchor: item.anchor, at };
    el.focus({ preventScroll: true });
    return () => {
      b.card = null;
    };
  }, [board, item.anchor, at]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={product?.title ?? item.label}
      tabIndex={-1}
      // 자리를 잡기 전 한 프레임은 투명하게 (visibility 로 숨기면 포커스를 받지 못함)
      style={{ opacity: 0 }}
      // 3D 가 보이도록 꼭 필요한 것만 작게
      className="pointer-events-auto absolute left-0 top-0 z-10 max-h-[calc(100%-1rem)] w-60 max-w-[calc(100%-1rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg outline-none"
    >
      <div className="-mr-1 -mt-1 flex items-center gap-1.5">
        {product?.badge && <span className="shrink-0 rounded bg-indigo-600 px-1 py-0.5 text-[10px] font-bold leading-none text-white">{product.badge}</span>}
        <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-slate-900">{itemName(item)}</p>
        <button type="button" onClick={onClose} aria-label="상품 창 닫기" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-sm text-slate-500 hover:bg-slate-100">
          ✕
        </button>
      </div>
      <p className="flex items-center gap-x-1 whitespace-nowrap text-[11px] leading-tight tabular-nums text-slate-700">
        {item.size}
        <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300" style={{ backgroundColor: item.color }} />
        <span className="truncate">{item.colorName}</span>
      </p>
      {loading ? (
        <div className="mt-1.5 h-9 animate-pulse rounded-lg bg-slate-100" />
      ) : product ? (
        <ProductActions item={item} product={product} source="showroom_pin" roomSize={roomSize} compact className="mt-1.5" />
      ) : (
        <KeywordCopy item={item} className="mt-1.5" />
      )}
      <AffiliateDisclosure variant="compact" className="mt-1.5" />
    </div>
  );
}

/** 쇼룸 가구마다 꽂힌 + 핀(켰을 때만)과, 핀·가구·상품 바를 눌렀을 때의 상품 창 하나 */
export function ShowroomPins({ board }: { board: BoardRef }) {
  const { items, selected, select, loading, roomSize } = useShowroomItems();
  const room = useLayoutStore((s) => s.room);
  const frames = useLayoutStore((s) => s.wallFrames);
  const showPins = useUiStore((s) => s.showShoppingPins);
  const spots = useMemo(() => new Map(items.map((i) => [i.key, pinSpot(i, room, frames)])), [items, room, frames]);

  const top = useMemo(() => selected && topSpot(selected, room, frames), [selected, room, frames]);

  const close = () => {
    // 핀을 숨겼으면 상품 바의 그 카드로
    const back = (selected && board.current.pins.get(selected.anchor)?.el) ?? document.querySelector<HTMLElement>('[data-selected="true"] button');
    select(null);
    back?.focus({ preventScroll: true });
  };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {showPins && items.map((item) => (
        <Pin
          key={item.key}
          board={board}
          item={item}
          at={spots.get(item.key)!}
          active={item === selected}
          onOpen={() => (item === selected ? close() : select(item.anchor))}
        />
      ))}
      {selected && top && <ProductCard key={selected.key} board={board} item={selected} at={top} loading={loading} roomSize={roomSize} onClose={close} />}
    </div>
  );
}
