import { useEffect, useState, type ReactNode } from 'react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { FrameInspector } from '../editor2d/FrameInspector';
import { FurnitureInspector } from '../editor2d/FurnitureInspector';
import { OpeningInspector } from '../editor2d/OpeningInspector';
import { Palette } from '../editor2d/Palette';
import { EntrywayInspector } from '../editor2d/EntrywayInspector';
import { VerandaInspector } from '../editor2d/VerandaInspector';
import { InteriorSearch } from './LazyInteriorSearch';

type Tab = 'furniture' | 'interior';

function SofaIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M4.5 9V6.5A2 2 0 0 1 6.5 4.5h7a2 2 0 0 1 2 2V9" />
      <path d="M3 9.5a1.5 1.5 0 0 1 3 0V11h8V9.5a1.5 1.5 0 0 1 3 0V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <path d="M5 15v1.5M15 15v1.5" strokeLinecap="round" />
    </svg>
  );
}

function SwatchIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <rect x="3" y="3" width="6" height="14" rx="1.5" />
      <path d="M9 7.5 12.2 4.3a1.5 1.5 0 0 1 2.1 0l1.4 1.4a1.5 1.5 0 0 1 0 2.1L9 14.5" />
      <path d="M9 17h7a1 1 0 0 0 1-1v-3.5a1 1 0 0 0-1-1h-2.5" />
      <circle cx="6" cy="14" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 서랍 접기·펼치기 화살표: 태블릿·데스크톱은 좌우, 휴대폰은 위아래 */
function DrawerChevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <g className="sm:hidden">
        <path d={open ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="hidden sm:inline">
        <path d={open ? 'M10 4L6 8l4 4' : 'M6 4l4 4-4 4'} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

const TABS: { id: Tab; label: string; short: string; icon: ReactNode }[] = [
  { id: 'furniture', label: '가구', short: '가구', icon: <SofaIcon /> },
  { id: 'interior', label: '인테리어 서치', short: '인테리어', icon: <SwatchIcon /> },
];

/** 모바일: 2D 패널 머리줄의 [+ 가구 / 인테리어] 서랍 열기·닫기 버튼 */
export function MobileDrawerToggle() {
  const open = useUiStore((s) => s.mobileDrawerOpen);
  const setOpen = useUiStore((s) => s.setMobileDrawerOpen);
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-controls="mobile-drawer-panel"
      className={`flex h-11 shrink-0 items-center gap-1 rounded-lg border px-3 text-[13px] font-semibold transition ${
        open
          ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
          : 'border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50'
      }`}
    >
      <span aria-hidden className="text-base leading-none">{open ? '−' : '+'}</span>
      가구 / 인테리어
    </button>
  );
}

/**
 * 모바일 서랍: 평소에는 접혀 있어 2D 평면을 넓게 쓰고, 펼치면 평면 위에 [가구] / [인테리어 서치].
 * 가구를 추가하거나 도면에서 가구·문·창문을 고르면 자동으로 접힘.
 */
export function MobileDrawer() {
  const [tab, setTab] = useState<Tab>('furniture');
  const open = useUiStore((s) => s.mobileDrawerOpen);
  const setOpen = useUiStore((s) => s.setMobileDrawerOpen);
  const selectedId = useLayoutStore((s) => s.selectedId);

  useEffect(() => {
    if (selectedId) setOpen(false);
  }, [selectedId, setOpen]);

  useBackLayer(open, () => setOpen(false));

  if (!open) return null;

  return (
    <div id="mobile-drawer-panel" data-phone-drawer className="flex max-h-[42dvh] shrink-0 flex-col border-b border-slate-100 bg-slate-50/60">
      <div role="tablist" aria-label="편집 도구" data-drawer-tabs className="mx-3 mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`mtab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="mobile-drawer-tabpanel"
            onClick={() => setTab(t.id)}
            className={`min-h-11 rounded-md px-2 text-[13px] font-semibold transition ${
              tab === t.id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="mobile-drawer-tabpanel" aria-labelledby={`mtab-${tab}`} className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'furniture' ? <Palette gridClass="grid-cols-2 min-[360px]:grid-cols-3 min-[600px]:grid-cols-6" /> : <InteriorSearch wide />}
      </div>
    </div>
  );
}

/**
 * 좌측 서랍: [가구] / [인테리어 서치] 탭.
 * 접으면 태블릿·데스크톱은 아이콘 레일만 남기고 2D 평면을 넓게, 휴대폰은 탭 줄만 남김.
 */
export function SidePanel() {
  const [tab, setTab] = useState<Tab>('furniture');
  const open = useUiStore((s) => s.drawerOpen);
  const setOpen = useUiStore((s) => s.setDrawerOpen);

  const openTab = (t: Tab) => {
    setTab(t);
    setOpen(true);
  };

  const toggle = (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-controls="side-drawer-panel"
      aria-label={open ? '가구·인테리어 패널 접기' : '가구·인테리어 패널 펼치기'}
      title={open ? '패널 접기 (평면을 넓게)' : '패널 펼치기'}
      className="touch-target grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:bg-slate-50 hover:text-slate-800"
    >
      <DrawerChevron open={open} />
    </button>
  );

  return (
    <aside
      data-side-drawer
      className={`flex shrink-0 flex-col border-b border-slate-100 transition-[width] duration-200 sm:border-b-0 sm:border-r ${
        open ? 'max-h-60 sm:max-h-none sm:w-52 xl:w-56' : 'sm:w-16'
      }`}
    >
      {/* 탭 + 접기 버튼 (접힌 태블릿·데스크톱에서는 세로 아이콘 레일) */}
      <div className={`m-3 mb-0 flex items-center gap-1.5 ${open ? '' : 'mb-3 sm:m-2 sm:flex-col sm:gap-2'}`}>
        <div
          role="tablist"
          aria-label="편집 도구"
          className={`grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 ${open ? '' : 'sm:hidden'}`}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={open && tab === t.id}
              aria-controls="side-drawer-panel"
              aria-label={t.label}
              title={t.label}
              onClick={() => openTab(t.id)}
              className={`touch-target whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-semibold transition ${
                open && tab === t.id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {/* 좁은 서랍(태블릿·데스크톱)에서는 접기 버튼과 한 줄에 들어가도록 짧은 이름 */}
              <span className="sm:hidden">{t.label}</span>
              <span className="hidden sm:inline">{t.short}</span>
            </button>
          ))}
        </div>
        {toggle}
        {!open &&
          TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => openTab(t.id)}
              title={`${t.label} 열기`}
              className="touch-target hidden w-12 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700 sm:flex"
            >
              {t.icon}
              <span className="text-[10px] font-semibold leading-none">{t.short}</span>
            </button>
          ))}
      </div>

      {open && (
        <>
          <div
            role="tabpanel"
            id="side-drawer-panel"
            aria-labelledby={`tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto p-3"
          >
            {tab === 'furniture' ? <Palette /> : <InteriorSearch />}
          </div>
          {/* 선택한 가구·문·창문 편집 (태블릿·데스크톱). 휴대폰과 서랍을 접었을 때는 화면 하단 시트로 표시 */}
          <FurnitureInspector variant="panel" className="hidden sm:block" />
          <OpeningInspector variant="panel" className="hidden sm:block" />
          <FrameInspector variant="panel" className="hidden sm:block" />
          <VerandaInspector variant="panel" className="hidden sm:block" />
          <EntrywayInspector variant="panel" className="hidden sm:block" />
        </>
      )}
    </aside>
  );
}
