import { canTilt, furnitureName, isBathroom, isStructure, isTabletop } from '../../data/furnitureCatalog';
import { useRotateTap } from '../../hooks/useRotateTap';
import {
  SIZE_PRESETS,
  SIZE_STEP,
  activePresetId,
  clampSize,
  defaultSize,
  sizeKeysOf,
  sizeLabel,
  sizeRange,
  type SizeKey,
} from '../../lib/furnitureSize';
import { furnitureTint, planFill } from '../../lib/colors';
import { isTilted } from '../../lib/geometry';
import { zoneOf } from '../../lib/veranda';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture } from '../../types/layout';
import { BathroomInspector } from './BathroomInspector';
import { ColorBar } from './ColorBar';
import { InnerWallOptions } from './InnerWallOptions';
import { LampOptions } from './LampOptions';
import { NumberStepper } from './NumberStepper';
import { CopyButton, LockButton, heldLook } from './ItemActions';
import { LockedNote } from './LockedNote';
import { PresetButton, RotateIcon } from './SizeParts';
import { TurnControls } from './TurnControls';

/** panel: 데스크톱 좌측 패널 · sheet: 하단 시트 · body: 모바일 미니 바에서 [크기]로 펼치는 본문(머리줄 없음) */
type Variant = 'panel' | 'sheet' | 'body';

/**
 * 90° 단위로만 도는 것(내부 벽·벽걸이 에어컨)의 회전 칸과 태블릿 머리줄의 90° 버튼. 그 밖의 가구는 TurnControls.
 * 회전 칸: [↻ 90°] 버튼 + 현재 각도(0°·90°·180°·270°).
 * - chip: 모바일 치수 본문 (프리셋 줄 맨 앞에 고정, 높이 40~44px)
 * - header: 태블릿 하단 시트 머리줄 ([기본 크기] 옆)
 * - row: 데스크톱 좌측 패널 (가로·세로·높이 행과 같은 정렬)
 */
function RotateButton({ item, look }: { item: Furniture; look: 'chip' | 'header' | 'row' }) {
  const tap = useRotateTap(item.id);
  const label = `90° 회전 (지금 ${item.rotation}°)`;
  // 버튼의 "90°"(한 번에 도는 양)와 헷갈리지 않게 현재 각도에는 "현재"를 붙임
  const angle = (cls: string) => (
    <span aria-live="polite" className={`whitespace-nowrap tabular-nums ${cls}`}>
      <span className="mr-0.5 text-[9px] font-medium">현재</span>
      {item.rotation}°
    </span>
  );

  if (look === 'row') {
    return (
      <div className="flex items-center gap-2">
        <div className="w-11 shrink-0 leading-tight">
          <div className="whitespace-nowrap text-xs font-semibold text-slate-700">회전</div>
          <div className="whitespace-nowrap text-[9px] text-slate-400">90° 단위</div>
        </div>
        <button
          type="button"
          {...tap}
          aria-label={label}
          className={`${heldLook(item.locked)} flex h-8 min-w-0 flex-1 touch-manipulation items-center justify-between gap-1 rounded-md border border-slate-200 bg-white pl-2 pr-1 text-xs font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 active:bg-indigo-100 coarse:h-[46px]`}
        >
          <span className="flex items-center gap-1 whitespace-nowrap">
            <RotateIcon className="h-3.5 w-3.5" />
            90° 회전
          </span>
          {angle('rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600')}
        </button>
      </div>
    );
  }

  const header = look === 'header';
  return (
    <button
      type="button"
      {...tap}
      aria-label={label}
      className={`${heldLook(item.locked)} flex shrink-0 touch-manipulation items-center gap-1 whitespace-nowrap border border-indigo-200 bg-indigo-50 font-semibold text-indigo-700 transition hover:bg-indigo-100 active:bg-indigo-200 ${
        header ? 'touch-target rounded-md py-1 pl-2 pr-1 text-[11px]' : 'h-10 rounded-full pl-2.5 pr-1 text-xs coarse:h-11'
      }`}
    >
      <RotateIcon className="h-3.5 w-3.5" />
      90°
      {angle(
        `ml-0.5 rounded-full bg-white font-semibold text-indigo-600 ring-1 ring-indigo-200 ${
          header ? 'px-1.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]'
        }`,
      )}
    </button>
  );
}

/** 하단 시트 머리줄의 버튼 */
const HEAD = 'touch-target flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium';

/**
 * 선택한 가구의 치수 편집기.
 * - panel: 데스크톱 좌측 패널 하단 고정 (세로 배치)
 * - sheet: 모바일 하단 진단 바 위 시트 (가로 3칸 + 프리셋 가로 스크롤)
 */
export function FurnitureInspector({ variant, className = '' }: { variant: Variant; className?: string }) {
  const item = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const main = useLayoutStore((s) => s.room);
  const veranda = useLayoutStore((s) => s.veranda);
  const resizeFurniture = useLayoutStore((s) => s.resizeFurniture);
  const select = useLayoutStore((s) => s.select);

  if (!item) return null;
  if (isBathroom(item.type)) return <BathroomInspector item={item} variant={variant} className={className} />;

  // 베란다에 놓인 가구의 크기는 베란다 안에서 정함
  const room = zoneOf(item, main, veranda)?.room ?? main;

  const name = furnitureName(item);
  // 화분은 고른 종류마다 기본 크기가 다름
  const styleDef = item.type === 'plant' ? SIZE_PRESETS.plant.find((p) => p.plantStyle === (item.plantStyle ?? 'medium')) : undefined;
  const structure = isStructure(item.type);
  // 내부 벽의 높이는 아래의 높이 모드로 고르므로 [기본 크기]는 길이와 두께만
  const def = { ...(styleDef ? { w: styleDef.w, d: styleDef.d, h: styleDef.h as number } : defaultSize(item.type)), ...(structure && { h: item.h }) };
  const isDefault = item.w === def.w && item.d === def.d && item.h === def.h;
  const presets = SIZE_PRESETS[item.type];
  const activeId = activePresetId(item);
  const sheet = variant !== 'panel';
  const free = canTilt(item.type);

  /** 프리셋·초기화: 방에 안 들어가면 줄여서 적용하고 알려 줌 */
  const applySize = (target: Partial<Pick<Furniture, 'w' | 'd' | 'h' | 'plantStyle'>>, label: string) => {
    resizeFurniture(item.id, target);
    if (item.locked) return;
    const after = useLayoutStore.getState().furniture.find((f) => f.id === item.id);
    // 비스듬한 채로 들어가지 않아 그대로 둔 것은 스토어가 이미 알림
    const fitted = after !== item && (['w', 'd', 'h'] as SizeKey[]).some((k) => target[k] !== undefined && (isTilted(item) ? after?.[k] : clampSize(item.type, k, target[k] as number, item.rotation, room)) !== target[k]);
    if (fitted && after) {
      useCloudStore.getState().showToast('info', `${label}: 방 크기에 맞춰 ${after.w}×${after.d}×${after.h}cm로 조정했어요`);
    }
  };

  const steppers = sizeKeysOf(item.type).map((k) => (
    <NumberStepper
      key={`${item.id}-${k}`}
      name={sizeLabel(item.type, k).name}
      short={sizeLabel(item.type, k).short}
      value={item[k]}
      range={sizeRange(item.type, k, item.rotation, room, k === 'w' ? item.d : k === 'd' ? item.w : 0)}
      step={SIZE_STEP}
      compact={sheet}
      onChange={(v) => resizeFurniture(item.id, { [k]: v })}
    />
  ));
  const presetButtons = presets.map((p) => (
    <PresetButton
      key={p.id}
      preset={p}
      active={p.id === activeId}
      chip={sheet}
      onApply={() => applySize({ w: p.w, d: p.d, ...(p.h ? { h: p.h } : {}), ...(p.plantStyle ? { plantStyle: p.plantStyle } : {}) }, `${name} ${p.label}`)}
    />
  ));
  const cols = steppers.length === 2 ? 'grid-cols-2' : 'grid-cols-3';
  /** 책상 스탠드: 크기 대신 두 가지 모양 중에서 고르고, 전원과 빛 색을 정함 */
  const lamp = isTabletop(item.type);
  const colors = structure ? (
    <InnerWallOptions item={item} room={room} layout={sheet ? 'line' : 'panel'} />
  ) : (
    <>
      {lamp && <LampOptions item={item} layout={sheet ? 'line' : 'panel'} />}
      <ColorBar id={item.id} color={item.color} shown={furnitureTint(item)} part={item.type === 'plant' ? '화분 색' : '색상'} layout={sheet ? 'line' : 'panel'} />
    </>
  );
  const resetLabel = structure ? `${def.w}×${def.d}` : `${def.w}×${def.d}×${def.h}`;

  if (variant === 'body') {
    // 세로 공간 절약: 90° 단위로만 도는 것은 회전 칸을 프리셋 줄 맨 앞에 고정 (프리셋만 가로로 넘김)
    return (
      <div className={className}>
        <LockedNote locked={item.locked} />
        {steppers.length > 0 && <div className={`mb-1 grid ${cols} gap-x-2 gap-y-1.5`}>{steppers}</div>}
        {free && <TurnControls item={item} className="mb-1.5" />}
        <div className="space-y-1.5">{colors}</div>
        <div className="mt-1 flex items-center gap-1.5">
          {!free && (
            <>
              <RotateButton item={item} look="chip" />
              <span aria-hidden className="h-6 w-px shrink-0 bg-slate-200" />
            </>
          )}
          <div className="-mr-3 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-3 [scrollbar-width:none]">
            {!lamp && (
              <button
                type="button"
                onClick={() => applySize(def, '기본 크기')}
                disabled={isDefault}
                className="touch-target flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
              >
                ↺ 기본 크기
              </button>
            )}
            {presetButtons}
          </div>
        </div>
      </div>
    );
  }

  if (sheet) {
    return (
      <section
        aria-label={lamp ? `${name} 설정` : `${name} 크기 조정`}
        className={`shrink-0 border-t border-slate-200 bg-white px-3 pb-3 pt-2.5 shadow-[0_-6px_16px_rgba(15,23,42,0.06)] ${structure ? 'max-h-[46vh] overflow-y-auto' : ''} ${className}`}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: planFill(item) }} />
          <span className="shrink-0 text-sm font-bold text-slate-800">{name}{lamp ? '' : ' 크기'}</span>
          <span className="truncate text-xs tabular-nums text-slate-500">
            {item.w}×{item.d}×{item.h}cm
          </span>
          <span className="ml-auto" />
          <LockButton id={item.id} locked={item.locked} className={HEAD} idle="border-slate-200 text-slate-600 hover:bg-slate-50" icon="h-3.5 w-3.5" />
          <CopyButton id={item.id} className={`${HEAD} border-slate-200 text-slate-600 hover:bg-slate-50`} icon="h-3.5 w-3.5" />
          <RotateButton item={item} look="header" />
          {!lamp && (
            <button
              type="button"
              onClick={() => applySize(def, '기본 크기')}
              disabled={isDefault}
              className="touch-target shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              ↺ 기본 크기
            </button>
          )}
          <button
            type="button"
            onClick={() => select(null)}
            aria-label="크기 조정 닫기 (선택 해제)"
            className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
        {item.locked && <div className="mt-2"><LockedNote locked /></div>}
        {steppers.length > 0 && <div className={`mt-2 grid ${cols} gap-2`}>{steppers}</div>}
        {free && <TurnControls item={item} quarter={false} className="mt-2" />}
        <div className="mt-1.5 space-y-1.5">{colors}</div>
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">{presetButtons}</div>
      </section>
    );
  }

  return (
    <section aria-label={lamp ? `${name} 설정` : `${name} 크기 조정`} className={`max-h-[70%] shrink-0 space-y-2.5 overflow-y-auto border-t border-slate-200 bg-slate-50/70 p-3 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{lamp ? '스탠드 설정' : '가구 크기'}</span>
        <span className="ml-auto flex min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: planFill(item) }} />
          <span className="truncate text-[11px] font-semibold text-slate-700">{name}</span>
        </span>
      </div>
      <LockedNote locked={item.locked} />
      <div className="space-y-1.5">
        {steppers}
        {free ? <TurnControls item={item} narrow className="pt-1" /> : <RotateButton item={item} look="row" />}
      </div>
      {colors}
      <div>
        <p className="mb-1 text-[10px] font-semibold text-slate-400">{item.type === 'plant' ? '식물 종류' : structure ? '빠른 길이' : lamp ? '모양' : '빠른 규격'}</p>
        <div className={`grid gap-1 ${presets.length === 4 || lamp ? 'grid-cols-2' : 'grid-cols-3'}`}>{presetButtons}</div>
      </div>
      {!lamp && (
        <button
          type="button"
          onClick={() => applySize(def, '기본 크기')}
          disabled={isDefault}
          aria-label="기본 크기로 초기화"
          className="flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] coarse:min-h-11 font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 disabled:shadow-none"
        >
          <span aria-hidden>↺</span> 기본 크기
          <span className="tabular-nums text-slate-400">{resetLabel}</span>
        </button>
      )}
    </section>
  );
}
