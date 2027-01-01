import { Canvas } from '@react-three/fiber';
import { Suspense, lazy, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace, Vector3, type Group, type Intersection, type Raycaster } from 'three';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useConflicts } from '../../hooks/useConflicts';
import { useBootStore } from '../../store/bootStore';
import { useIsMobile, useIsPhone, useTouchDevice } from '../../hooks/useMediaQuery';
import { isWallMounted } from '../../data/furnitureCatalog';
import type { InsidePreset } from '../../lib/interiorView';
import { MOBILE_LIMIT, isMobileGPU } from '../../lib/gpuProfile';
import { fileMissing } from '../../lib/lateFile';
import { computeSun } from '../../lib/sun';
import { spaceRect } from '../../lib/veranda';
import { forgetTap, PICK_SLOP_PX, rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { useSheetStore } from '../../store/sheetStore';
import { useUiStore, type Quality } from '../../store/uiStore';
import type { Furniture, Room, Veranda } from '../../types/layout';
import { Canvas3DErrorBoundary, Canvas3DNotice, ErrorBoundary } from '../ErrorBoundary';
import { loadRenderStudio } from '../render/load';
import { RenderFallback } from '../render/RenderFallback';
import { CaptureBridge } from './CaptureBridge';
import { ContactShadows } from './ContactShadows';
import { FLOOR_Y, M } from './coords';
import { DayDriver } from './DayDriver';
import { Decor } from './Decor';
import { Furniture3D } from './Furniture3D';
import { InnerSwings } from './InnerDoor3D';
import { OVERVIEW_FOV } from './insideCamera';
import { InsideBar, InsidePanel, LookHint, LookSwitch, PresetButtons } from './InsidePanel';
import { GroundPad } from './GroundPad';
import { InsideLoop } from './InsideLoop';
import { InteriorControls, type InsideMemory } from './InteriorControls';
import { drawNearFirst } from './drawOrder';
import { ItemDrag } from './ItemDrag';
import { useLookStore } from './look';
import { disposeSharedMaterials } from './materials';
import { OverviewLoop } from './OverviewLoop';
import { OVERVIEWS, OverviewControls, ShowroomOrbit, type OverviewMemory, type OverviewMode } from './OverviewControls';
import { DECOR_LAYER, PICK_LAYER } from './parts';
import { PinToggle } from '../showroom/Showroom';
import { PinProjector, ShowroomPins, usePinBoard } from './ShowroomPins';
import { PostStage } from './PostStage';
import { BaseFinishProvider, RoomShell } from './RoomShell';
import { SceneLighting } from './SceneLighting';
import { SelectionBar3D } from './SelectionBar3D';
import { MarkWarmup } from './SelectionMark';
import { IdleWarmup, ShaderWarmup } from './ShaderWarmup';
import { ShadowGate } from './ShadowGate';
import { SunBeams } from './SunBeams';
import { useCanvasRecovery } from './useCanvasRecovery';
import { useStaged } from './useStaged';
import { WallFixtures } from './WallFixtures';
import { WallFrames3D } from './WallFrames3D';
import { WallUnit3D } from './WallUnit3D';

const loadStudio = () => lazy(loadRenderStudio);

/** 화면 해상도 배율 상한. 고화질은 화면 배율 그대로(최대 2배) 고정해, 채광을 재생하는 동안에도 낮추지 않음 */
const MAX_DPR: Record<Quality, number> = { high: 2, standard: 1.25 };
/** 화면이 큰 태블릿의 픽셀 수 상한 (그래픽 메모리·발열 보호) */
const TOUCH_PIXELS = 2_600_000;
/** 햇빛 그림자 맵 한 변의 칸 수 */
const SHADOW_SIZE: Record<Quality, { touch: number; desktop: number }> = {
  high: { touch: 2048, desktop: 4096 },
  standard: { touch: 1024, desktop: 1024 },
};
const QUALITY_LABEL: Record<Quality, string> = { high: '고화질', standard: '표준' };

/**
 * 가구 밑 접지 그림자(AO). 두 가지 그늘을 겹친다:
 *  - 주변(around): 바닥에서 1.3m 까지, 넓게 번지는 그늘 → 침대·책상 아래의 묵직한 어둠
 *  - 접점(contact): 바닥에서 20cm 안쪽만, 9cm 까지만 번지는 짙은 그늘 → 다리·걸레받이 턱이 바닥에 딱 붙어 보임
 * 배치가 바뀔 때만 다시 구워 매 프레임 비용 없이 2D 편집과 실시간 동기화.
 * 후처리 AO 가 켜진 실내뷰에서는 같은 자리가 두 번 어두워지지 않게 옅게.
 */
function GroundShadows({ furniture, room, veranda, high }: { furniture: Furniture[]; room: Room; veranda: Veranda | null; high: boolean }) {
  // furniture 는 다시 굽는 시점을 정하는 용도 (값이 바뀌면 이 컴포넌트가 다시 렌더됨)
  void furniture;
  const ao = useLookStore((s) => s.ao);
  const all = spaceRect(room, veranda);
  // 넓은 방에서도 그늘이 뭉개지지 않게 1m 에 150칸 안팎 (그래픽 메모리를 지키려고 상한을 둠)
  const cells = Math.ceil((M(Math.max(all.w, all.h)) * 150) / 128) * 128;
  return (
    <ContactShadows
      floorY={FLOOR_Y}
      lift={0.012}
      width={M(all.w)}
      depth={M(all.h)}
      center={[M(all.x + all.w / 2 - room.width / 2), M(all.y + all.h / 2 - room.depth / 2)]}
      resolution={high ? Math.min(1536, Math.max(1024, cells)) : Math.min(768, Math.max(512, cells / 2))}
      around={{ reach: 1.1, blur: 0.3, opacity: ao ? 0.56 : 0.72 }}
      contact={{ reach: 0.12, blur: 0.05, opacity: ao ? 0.8 : 0.92 }}
    />
  );
}

/** 시간대에 따라 바뀌는 배경 그라데이션 (캔버스는 투명). 방에 가려 안 보이는 실내뷰에서는 다시 칠하지 않음 */
function SkyBackdrop() {
  const inside = useUiStore((s) => s.inside);
  const last = useRef(14);
  const hour = useLayoutStore((s) => (inside ? last.current : s.hour));
  last.current = hour;
  const facing = useLayoutStore((s) => s.facing);
  const sun = useMemo(() => computeSun(hour, facing), [hour, facing]);
  return (
    <div
      // 다크모드는 시간대와 상관없이 차분한 스튜디오 배경 (방 안의 빛과 가구 색은 그대로)
      className="absolute inset-0 transition-[background] duration-300 dark:!bg-[radial-gradient(120%_90%_at_50%_15%,#232c3d_0%,#141923_100%)]"
      style={{ background: `radial-gradient(130% 110% at 50% 30%, ${sun.backgroundBottom} 0%, ${sun.backgroundTop} 100%)` }}
    />
  );
}

/** 가구·문·창 말고 다른 곳을 눌렀을 때 받는 자리: 어디를 누르든 가장 뒤에서 맞음 */
function behindAll(this: Group, _: Raycaster, hits: Intersection[]) {
  hits.push({ distance: 1e5, point: new Vector3(), object: this });
}

/** 시점을 끊어 옮길 때 화면을 가리는 시간 (ms) */
const VEIL_MS = 130;

/** 시점을 건너뛸 때 화면을 잠깐 배경색으로 덮는 막. [막, 가린 사이에 할 일을 넘기는 함수] */
function useVeil() {
  const ref = useRef<HTMLDivElement>(null);
  const cut = useCallback((move: () => void) => {
    const el = ref.current;
    if (!el) return move();
    el.style.transitionDuration = `${VEIL_MS}ms`;
    el.style.opacity = '1';
    window.setTimeout(() => {
      move();
      // 옮긴 자리를 두 프레임 그린 뒤 걷음
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          el.style.transitionDuration = `${VEIL_MS * 2}ms`;
          el.style.opacity = '0';
        }),
      );
    }, VEIL_MS);
  }, []);
  return [ref, cut] as const;
}

export function Scene3D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const veranda = useLayoutStore((s) => s.veranda);
  const entryway = useLayoutStore((s) => s.entryway);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const interior = useLayoutStore((s) => s.interior);
  const { conflictIds, blockedDoors } = useConflicts();
  const sheetBusy = useSheetStore((s) => s.busy);
  // [2D] 화면에서는 3D 패널이 숨겨지므로 렌더 루프를 멈춰 태블릿 배터리·발열 절약
  // 쇼룸은 같은 캔버스에 배치만 바꿔 그림: 그래픽 장치 연결(WebGL 컨텍스트)이 늘 하나이고, 뒤에서 따로 도는 3D 가 없음
  const showroom = useUiStore((s) => s.showroom);
  const hidden = useUiStore((s) => s.view === '2d') && !showroom;
  const chosen = useUiStore((s) => (s.showroom ? s.showroomQuality : s.quality));
  const setQuality = (q: Quality) => (showroom ? useUiStore.setState({ showroomQuality: q }) : useUiStore.getState().setQuality(q));
  // 실사 렌더 창: 열려 있고 장면을 얼린 뒤(frozen)에는 뒤의 실시간 화면을 쉬게 해 그래픽 장치를 넘겨 줌
  const [studio, setStudio] = useState<{ width: number; height: number; frozen: boolean } | null>(null);
  // 실내뷰: 고른 구도와, 그 뒤 손으로 시점을 바꿨는지
  const [shot, setShot] = useState<{ preset: InsidePreset; nonce: number }>({ preset: 'corner1', nonce: 0 });
  const [roaming, setRoaming] = useState(false);
  const insideMemory = useRef<InsideMemory>({ here: null, kept: null });
  const { canvasMountKey, isContextLost, light, broken, watch, remount, broke, retry, trust } = useCanvasRecovery({
    hold: studio?.frozen ?? false,
    // 걸어 다니던 자리를 새 캔버스로 넘김
    beforeRemount: () => {
      const pose = insideMemory.current.here?.() ?? null;
      insideMemory.current.kept = pose;
      if (!pose) setRoaming(false);
    },
  });
  const quality: Quality = light ? 'standard' : chosen;
  const phone = useIsPhone();
  const mobile = useIsMobile();
  const only3d = useUiStore((s) => s.view === '3d');
  const inside = useUiStore((s) => s.inside);
  const setInside = useUiStore((s) => s.setInside);
  // 셰이더 준비가 끝난 화질. 준비 중에는 렌더를 멈춰 첫 화면은 배경만, 화질 전환 때는 직전 화면을 그대로 보여 줌
  // 방이 통째로 바뀌어 가구를 나눠 세우는 동안에도 멈춰 두고, 다 세운 뒤 새 재질까지 준비해서 한 번에 보임
  const staged = useStaged(furniture, sheetBusy, canvasMountKey);
  const [compiled, setCompiled] = useState<{ quality: Quality; round: number } | null>(null);
  const tuned = compiled?.quality === quality;
  const preparing = !tuned || !staged.done || compiled?.round !== staged.round;
  const warmed = useCallback((variant: string) => {
    const [q, round] = variant.split('|');
    setCompiled({ quality: q as Quality, round: Number(round) });
  }, []);
  const narrow = useTouchDevice();
  // 태블릿은 화면이 넓고 마우스·펜이 붙어 있어도 모바일 GPU 의 한도를 따름
  const mobileGpu = isMobileGPU();
  const touch = narrow || mobileGpu;
  const shown = compiled?.quality ?? quality;
  const maxDpr = touch ? Math.max(1, Math.min(MAX_DPR[shown], mobileGpu ? MOBILE_LIMIT.dpr : Infinity, Math.sqrt(TOUCH_PIXELS / (window.screen.width * window.screen.height)))) : MAX_DPR[shown];
  // 준비 화면(SceneSkeleton)은 첫 그림이 실제로 나온 뒤에 걷음. 3D 를 쓸 수 없거나 복구 안내가 떠 있으면 가리지 않게 바로
  const booting = compiled === null && !broken && !isContextLost;
  useLayoutEffect(() => {
    if (booting) return useBootStore.setState({ scene: 'waiting' });
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => useBootStore.setState({ scene: 'ready' }));
    });
    return () => cancelAnimationFrame(frame);
  }, [booting]);
  // 3D 화면을 새로 만들면 셰이더도 처음부터 다시 준비. 사라진 화면이 쥐고 있던 공유 재질·텍스처는 놓아 줌
  useLayoutEffect(() => {
    setCompiled(null);
    return disposeSharedMaterials;
  }, [canvasMountKey]);
  const [view, setView] = useState<{ mode: OverviewMode; nonce: number }>({ mode: 'persp', nonce: 0 });
  const overview = useRef<OverviewMemory | null>(null);

  const [saving, setSaving] = useState(false);
  const [veil, cut] = useVeil();
  const pins = usePinBoard();
  // 내 방 ↔ 쇼룸, 다른 원룸으로 옮기면 실내뷰는 첫 구도부터
  useLayoutEffect(() => {
    setRoaming(false);
    setShot((s) => ({ preset: 'corner1', nonce: s.nonce + 1 }));
  }, [showroom]);
  // 템플릿을 불러와 방이 통째로 바뀌면: 돌려 둔 시점은 잊고 방 전체가 보이는 투시부터, 실내뷰는 첫 구도부터
  const wholeView = useUiStore((s) => s.wholeView);
  const seenWhole = useRef(wholeView);
  useLayoutEffect(() => {
    if (seenWhole.current === wholeView) return;
    seenWhole.current = wholeView;
    overview.current = null;
    insideMemory.current.kept = null;
    setView((v) => ({ mode: 'persp', nonce: v.nonce + 1 }));
    setRoaming(false);
    setShot((s) => ({ preset: 'corner1', nonce: s.nonce + 1 }));
  }, [wholeView]);
  const frame = useRef<HTMLDivElement>(null);
  /** 끌어서 옮길 수 있는 가구·액자 묶음 */
  const items = useRef<Group>(null);
  const hung = staged.shown.filter((f) => isWallMounted(f.type));
  const standing = staged.shown.filter((f) => !isWallMounted(f.type));
  const picked = useLayoutStore((s) => [s.furniture, s.wallFrames].some((list) => list.some((f) => f.id === s.selectedId)));
  const roam = useCallback(() => setRoaming(true), []);
  const switchLook = (next: boolean) => {
    if (next === useUiStore.getState().inside) return;
    cut(() => {
      insideMemory.current.kept = null;
      setRoaming(false);
      setInside(next);
    });
  };
  const pickShot = (preset: InsidePreset) => {
    setRoaming(false);
    setShot((s) => ({ preset, nonce: s.nonce + 1 }));
  };
  const [RenderStudio, setRenderStudio] = useState(loadStudio);
  const openStudio = () => {
    const box = frame.current;
    if (box && !saving) setStudio({ width: box.clientWidth, height: box.clientHeight, frozen: false });
  };
  const closeStudio = () => setStudio(null);
  useBackLayer(studio !== null, closeStudio);
  const savePhoto = async () => {
    const box = frame.current;
    if (!box || saving) return;
    setSaving(true);
    const photo = await import('../../lib/photo').catch(fileMissing);
    await photo?.saveInteriorPhoto({ width: box.clientWidth, height: box.clientHeight });
    setSaving(false);
  };
  /** 실사 렌더를 쓸 수 없을 때: 창을 닫고 일반 실내 사진으로 */
  const photoInstead = () => {
    closeStudio();
    void savePhoto();
  };

  /** 고른 가구·액자의 조작 줄. 휴대폰 분할 화면에는 아래에 편집 줄이 이미 있음 */
  const bar = (place: string) => (!mobile || only3d) && !preparing && !broken && !isContextLost && !sheetBusy && <SelectionBar3D sizable={phone} className={place} />;

  return (
    <div ref={frame} className="relative h-full w-full overflow-hidden">
      <SkyBackdrop />
      {broken ? (
        <Canvas3DNotice onReload={retry} />
      ) : (
        <Canvas3DErrorBoundary key={canvasMountKey} onError={broke} onReload={retry}>
          <Canvas
            frameloop={!isContextLost && (sheetBusy || !(hidden || preparing || studio?.frozen)) ? 'always' : 'never'}
            shadows="soft"
            dpr={[1, maxDpr]}
            // preserveDrawingBuffer: 4컷 시트 캡처 시 드로잉 버퍼가 비워져 검은/빈 화면이 찍히는 것 방지
            // 노출(toneMappingExposure)은 시간대마다 달라 SceneLighting 에서 설정. shadows="soft" = PCFSoftShadowMap
            gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace }}
            camera={{ position: OVERVIEWS.persp.position, fov: OVERVIEW_FOV, near: 0.1, far: 100 }}
            onCreated={({ gl, camera, raycaster }) => {
              gl.toneMapping = ACESFilmicToneMapping;
              gl.outputColorSpace = SRGBColorSpace;
              // 셰이더 오류 검사는 그래픽 장치의 답을 기다려야 해서, 재질이 처음 쓰일 때 화면이 끊길 수 있음 → 개발 중에만
              gl.debug.checkShaderErrors = import.meta.env.DEV;
              // 장식 레이어(접지 그림자 제외 대상)도 메인 카메라에는 보이게
              camera.layers.enable(DECOR_LAYER);
              // 문·창 클릭 판정 상자: 화면엔 안 그리고 클릭 판정만
              raycaster.layers.enable(PICK_LAYER);
              drawNearFirst(gl, camera);
              watch(gl);
            }}
          >
            <group
              raycast={behindAll}
              onClick={(e) => {
                // 빈 곳을 짧게 누르면 선택 해제. 화면을 돌린 것이면 그대로 둠
                if (e.delta > PICK_SLOP_PX) return;
                // 방금 탭한 가구를 빠르게 다시 탭했는데 화면이 밀려 빗나간 경우 → 그 가구 회전
                const repeat = repeatTapTarget(e.nativeEvent);
                if (repeat) {
                  rotateFurniture(repeat);
                  rememberTap(repeat, e.nativeEvent);
                } else {
                  forgetTap();
                  select(null);
                }
              }}
            />
            <DayDriver />
            <MarkWarmup />
            <group position={[0, FLOOR_Y, 0]}>
              <SceneLighting shadowSize={Math.min(SHADOW_SIZE[quality][touch ? 'touch' : 'desktop'], mobileGpu ? MOBILE_LIMIT.shadow : Infinity)} />
              <BaseFinishProvider interior={interior}>
                <RoomShell
                  room={room}
                  openings={openings}
                  entryway={entryway}
                  blockedDoors={blockedDoors}
                  interior={interior}
                  selectedId={selectedId}
                  onSelect={select}
                  showGuides={!sheetBusy && !showroom}
                />
                <InnerSwings room={room} furniture={furniture} selectedId={selectedId} blockedDoors={blockedDoors} />
                <WallFixtures room={room} openings={openings} furniture={furniture} frames={wallFrames} />
                <Decor room={room} furniture={furniture} interior={interior} />
                <group ref={items}>
                  <WallFrames3D room={room} frames={wallFrames} selectedId={selectedId} onSelect={select} showGuides={!sheetBusy} />
                  {hung.map((f) => (
                    <WallUnit3D key={f.id} item={f} room={room} selected={f.id === selectedId} conflict={conflictIds.has(f.id)} onSelect={select} showGuides={!sheetBusy} />
                  ))}
                  {standing.map((f) => (
                    <Furniture3D
                      key={f.id}
                      item={f}
                      room={room}
                      selected={f.id === selectedId}
                      conflict={conflictIds.has(f.id)}
                      onSelect={select}
                      onRotate={rotateFurniture}
                    />
                  ))}
                </group>
              </BaseFinishProvider>
              <SunBeams room={room} openings={openings} furniture={furniture} />
              <CaptureBridge room={room} openings={openings} furniture={furniture} />
            </group>
            <GroundPad room={room} veranda={veranda} />
            <ShadowGate />
            <GroundShadows furniture={furniture} room={room} veranda={veranda} high={quality === 'high'} />
            {!inside && <OverviewLoop sharp={!light} />}
            {inside ? (
              <>
                <InteriorControls key={showroom ?? 'mine'} room={room} openings={openings} furniture={furniture} request={shot} memory={insideMemory} onCut={cut} onMove={roam} />
                <InsideLoop high={quality === 'high'} sharp={!light} />
              </>
            ) : showroom ? (
              <ShowroomOrbit key={showroom} room={room} />
            ) : (
              <OverviewControls mode={view.mode} nonce={view.nonce} room={room} veranda={veranda} phone={phone} memory={overview} />
            )}
            <ItemDrag items={items} room={room} enabled={!showroom && !sheetBusy && !studio && !saving && !hidden} />
            {showroom && <PinProjector board={pins} />}
            <PostStage enabled={quality === 'high' && tuned} />
            {staged.done && <ShaderWarmup variant={`${quality}|${staged.round}`} onReady={warmed} />}
            {tuned && <IdleWarmup effects={quality === 'high'} interior={interior} />}
          </Canvas>
        </Canvas3DErrorBoundary>
      )}
      <div ref={veil} className="pointer-events-none absolute inset-0 bg-stone-100 opacity-0 transition-opacity" />

      {/* 화질을 바꾸는 동안. 처음 준비할 때는 SceneSkeleton 이 덮고 있음 */}
      {preparing && compiled !== null && !sheetBusy && !broken && !isContextLost && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-live="polite">
          <div className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-white/90 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            3D 화면 준비 중...
          </div>
        </div>
      )}

      {isContextLost && !sheetBusy && (
        <div className="absolute inset-0 grid place-items-center bg-slate-50/90 p-4 backdrop-blur-sm" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm font-medium text-slate-700 shadow-sm">
            <span className="flex items-center gap-2.5">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
              3D 화면을 복구하는 중입니다...
            </span>
            <button type="button" onClick={remount} className="touch-target rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
              지금 다시 불러오기
            </button>
          </div>
        </div>
      )}

      <div className="absolute left-2 top-2 md:left-3 md:top-3">
        <LookSwitch inside={inside} onChange={switchLook} />
      </div>
      {!inside && !showroom && (
        <div className="slim absolute right-2 top-2 flex gap-0.5 rounded-lg border border-slate-200 bg-white/90 p-0.5 shadow-sm backdrop-blur max-md:rounded-full max-md:bg-white/85 max-md:backdrop-blur-md max-md:[--touch:28px] md:right-3 md:top-3">
          {(Object.keys(OVERVIEWS) as OverviewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setView((v) => ({ mode: m, nonce: v.nonce + 1 }))}
              className={`touch-target rounded-md px-2.5 py-1.5 text-xs font-medium transition max-md:rounded-full max-md:py-1 ${
                view.mode === m ? 'bg-slate-800 text-white shadow-sm dark:bg-indigo-600' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {OVERVIEWS[m].label}
            </button>
          ))}
        </div>
      )}
      {inside ? (
        <>
          {!preparing && <LookHint roaming={roaming} lower={showroom !== null} />}
          {showroom ? (
            <div className="slim absolute inset-x-2 bottom-2 mx-auto max-w-lg rounded-lg border border-slate-200 bg-white/90 p-1 shadow-sm backdrop-blur max-md:bg-white/85 max-md:p-0.5 max-md:backdrop-blur-md max-md:[--touch:32px] md:bottom-3">
              <PresetButtons preset={roaming ? null : shot.preset} onPreset={pickShot} />
            </div>
          ) : phone ? (
            <InsideBar preset={roaming ? null : shot.preset} onPreset={pickShot} saving={saving} onSave={() => void savePhoto()} onRender={openStudio} above={bar('bottom-full mb-1.5')} />
          ) : (
            <InsidePanel preset={roaming ? null : shot.preset} onPreset={pickShot} saving={saving} onSave={() => void savePhoto()} onRender={openStudio} above={bar('bottom-full mb-2')} />
          )}
        </>
      ) : (
        <>
          {!showroom && bar('bottom-12 md:bottom-14')}
          <div
            className={`pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/80 px-2 py-1 text-[11px] text-slate-600 backdrop-blur dark:bg-white/90 max-md:bottom-2 max-md:left-2 ${
              showroom ? '' : picked ? 'max-[359px]:hidden' : 'max-[359px]:bottom-12'
            }`}
          >
            {showroom ? (
              <>
                <span className="coarse:hidden">드래그: 회전 · 휠: 확대 · 우클릭 드래그: 이동</span>
                <span className="hidden coarse:inline">한 손가락: 회전 · 두 손가락: 확대·이동</span>
              </>
            ) : picked ? (
              '고른 것을 끌면 이동 · 빈 곳을 끌면 회전'
            ) : (
              <>
                <span className="coarse:hidden">클릭: 가구 선택 · 드래그: 회전 · 휠: 확대</span>
                <span className="hidden coarse:inline">가구 톡: 선택 · 끌기: 회전 · 두 손가락: 확대</span>
              </>
            )}
          </div>
        </>
      )}

      <div
        role="radiogroup"
        aria-label="3D 화질"
        className={`slim absolute flex gap-0.5 rounded-lg border border-slate-200 bg-white/90 p-0.5 shadow-sm backdrop-blur max-md:rounded-full max-md:bg-white/85 max-md:backdrop-blur-md max-md:[--touch:28px] ${
          inside || showroom ? 'right-2 top-2 md:right-3 md:top-3' : 'bottom-2 right-2 md:bottom-3 md:right-3'
        }`}
      >
        {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => (
          <button
            key={q}
            type="button"
            role="radio"
            aria-checked={quality === q}
            onClick={() => {
              setQuality(q);
              trust();
            }}
            className={`touch-target whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition max-md:rounded-full max-md:px-2.5 ${
              quality === q ? 'bg-slate-800 text-white shadow-sm dark:bg-indigo-600' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {QUALITY_LABEL[q]}
          </button>
        ))}
      </div>

      {showroom && !preparing && !broken && !isContextLost && (
        <>
          <div className="slim absolute right-2 top-12 z-[5] max-md:[--touch:32px] md:right-3 md:top-14 md:coarse:top-[4.5rem]">
            <PinToggle id={showroom} />
          </div>
          <ShowroomPins key={showroom} board={pins} />
        </>
      )}

      {studio && (
        <ErrorBoundary
          onError={(e) => {
            console.error(e);
            // 인터넷이 끊겼거나 그사이 새 버전이 배포되어 파일이 바뀐 경우. 다음에 누르면 처음부터 다시 받음
            setRenderStudio(loadStudio);
          }}
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4">
              <RenderFallback
                reason="필요한 파일을 받지 못했어요. 인터넷 연결을 확인해 주세요. 그래도 안 되면 배치를 저장한 뒤 새로고침해 주세요."
                onPhoto={photoInstead}
                onClose={closeStudio}
              />
            </div>
          }
        >
          <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-slate-950 text-sm font-medium text-white" role="status">실사 렌더 준비 중...</div>}>
            <RenderStudio view={studio} onFrozen={() => setStudio((s) => s && { ...s, frozen: true })} onClose={closeStudio} onPhoto={photoInstead} />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* 4컷 캡처 중에는 캔버스 버퍼 크기·시점이 잠시 바뀌므로 가림막 표시 */}
      {sheetBusy && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-slate-50/90 backdrop-blur-sm" role="status" aria-live="polite">
          <div className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            4개 시점 생성 중...
          </div>
        </div>
      )}
    </div>
  );
}
