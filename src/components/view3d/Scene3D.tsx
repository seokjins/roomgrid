import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace, type Vector3 } from 'three';
import { useConflicts } from '../../hooks/useConflicts';
import { useTouchDevice } from '../../hooks/useMediaQuery';
import { computeSun } from '../../lib/sun';
import { forgetTap, rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { useLayoutStore } from '../../store/layoutStore';
import { useSheetStore } from '../../store/sheetStore';
import { useUiStore, type Quality } from '../../store/uiStore';
import type { Furniture, Room } from '../../types/layout';
import { CaptureBridge } from './CaptureBridge';
import { ContactShadows } from './ContactShadows';
import { M } from './coords';
import { Decor } from './Decor';
import { Furniture3D } from './Furniture3D';
import { disposeSharedMaterials } from './materials';
import { DECOR_LAYER, PICK_LAYER } from './parts';
import { RoomShell } from './RoomShell';
import { SceneLighting } from './SceneLighting';
import { ShaderWarmup } from './ShaderWarmup';
import { ShadowGate } from './ShadowGate';
import { SunBeams } from './SunBeams';
import { WallFrames3D } from './WallFrames3D';

/** 화면 해상도 배율 상한: 휴대폰·태블릿은 고화질이어도 1.5배까지 */
const MAX_DPR: Record<Quality, { touch: number; desktop: number }> = {
  high: { touch: 1.5, desktop: 2 },
  standard: { touch: 1.25, desktop: 1.25 },
};
const QUALITY_LABEL: Record<Quality, string> = { high: '고화질', standard: '표준' };

/** 방 바닥 높이 (월드 y): 카메라 타깃보다 살짝 아래 */
const FLOOR_Y = -0.02;

/**
 * 가구 밑 접지 그림자(AO). 두 가지 그늘을 겹친다:
 *  - 주변(around): 바닥에서 1.3m 까지, 넓게 번지는 그늘 → 침대·책상 아래의 묵직한 어둠
 *  - 접점(contact): 바닥에서 20cm 안쪽만, 9cm 까지만 번지는 짙은 그늘 → 다리·걸레받이 턱이 바닥에 딱 붙어 보임
 * 배치가 바뀔 때만 다시 구워 매 프레임 비용 없이 2D 편집과 실시간 동기화.
 */
function GroundShadows({ furniture, room, high }: { furniture: Furniture[]; room: Room; high: boolean }) {
  // furniture 는 다시 굽는 시점을 정하는 용도 (값이 바뀌면 이 컴포넌트가 다시 렌더됨)
  void furniture;
  return (
    <ContactShadows
      floorY={FLOOR_Y}
      lift={0.012}
      width={M(room.width)}
      depth={M(room.depth)}
      resolution={high ? 1024 : 512}
      around={{ reach: 1.3, blur: 0.26, opacity: 0.9 }}
      contact={{ reach: 0.2, blur: 0.09, opacity: 0.95 }}
    />
  );
}

/** 시간대에 따라 바뀌는 배경 그라데이션 (캔버스는 투명) */
function SkyBackdrop() {
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const sun = useMemo(() => computeSun(hour, facing), [hour, facing]);
  return (
    <div
      className="absolute inset-0 transition-[background] duration-300"
      style={{ background: `radial-gradient(120% 90% at 50% 15%, ${sun.backgroundBottom} 0%, ${sun.backgroundTop} 100%)` }}
    />
  );
}

type ViewMode = 'persp' | 'top' | 'corner';

const VIEWS: Record<ViewMode, { label: string; position: [number, number, number]; target: [number, number, number] }> = {
  persp: { label: '투시', position: [0.6, 4.2, 5.4], target: [0, 0.6, 0] },
  top: { label: '탑뷰', position: [0, 7.5, 0.01], target: [0, 0, 0] },
  corner: { label: '코너', position: [4.6, 3.4, -3.8], target: [0, 0.6, 0] },
};

type ControlsLike = { target: Vector3; update: () => void };

/** 기본 시점은 360×320 방 기준. 방 크기에 비례해 카메라 거리를 늘리고 줄임 */
const viewFit = (width: number, depth: number) => Math.max(0.8, Math.hypot(width, depth) / Math.hypot(360, 320));

/** 시점 프리셋이 바뀌거나 방 크기가 바뀌면 카메라와 OrbitControls 타깃을 이동 */
function CameraRig({ mode, nonce, width, depth }: { mode: ViewMode; nonce: number; width: number; depth: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;

  useEffect(() => {
    const v = VIEWS[mode];
    const k = viewFit(width, depth);
    camera.position.set(v.position[0] * k, v.position[1] * k, v.position[2] * k);
    if (controls) {
      controls.target.set(...v.target);
      controls.update();
    } else {
      camera.lookAt(...v.target);
    }
  }, [mode, nonce, camera, controls, width, depth]);

  return null;
}

export function Scene3D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const interior = useLayoutStore((s) => s.interior);
  const { conflictIds, doorBlocked } = useConflicts();
  const sheetBusy = useSheetStore((s) => s.busy);
  // [2D] 화면에서는 3D 패널이 숨겨지므로 렌더 루프를 멈춰 태블릿 배터리·발열 절약
  const hidden = useUiStore((s) => s.view === '2d');
  const quality = useUiStore((s) => s.quality);
  const setQuality = useUiStore((s) => s.setQuality);
  // 셰이더 준비가 끝난 화질. 준비 중에는 렌더를 멈춰 첫 화면은 배경만, 화질 전환 때는 직전 화면을 그대로 보여 줌
  const [compiled, setCompiled] = useState<Quality | null>(null);
  const preparing = compiled !== quality;
  const maxDpr = MAX_DPR[compiled ?? quality][useTouchDevice() ? 'touch' : 'desktop'];
  // 3D 화면이 사라지면 공유 재질·텍스처의 GPU 메모리 해제
  useEffect(() => disposeSharedMaterials, []);
  const [view, setView] = useState<{ mode: ViewMode; nonce: number }>({ mode: 'persp', nonce: 0 });

  return (
    <div className="relative h-full w-full overflow-hidden">
      <SkyBackdrop />
      <Canvas
        frameloop={sheetBusy || !(hidden || preparing) ? 'always' : 'never'}
        shadows="soft"
        dpr={[1, maxDpr]}
        // preserveDrawingBuffer: 4컷 시트 캡처 시 드로잉 버퍼가 비워져 검은/빈 화면이 찍히는 것 방지
        // 노출(toneMappingExposure)은 시간대마다 달라 SceneLighting 에서 설정. shadows="soft" = PCFSoftShadowMap
        gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace }}
        camera={{ position: VIEWS.persp.position, fov: 42, near: 0.1, far: 100 }}
        onCreated={({ gl, camera, raycaster }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.outputColorSpace = SRGBColorSpace;
          // 장식 레이어(접지 그림자 제외 대상)도 메인 카메라에는 보이게
          camera.layers.enable(DECOR_LAYER);
          // 문·창 클릭 판정 상자: 화면엔 안 그리고 클릭 판정만
          raycaster.layers.enable(PICK_LAYER);
        }}
        onPointerMissed={(e) => {
          // 방금 탭한 가구를 빠르게 다시 탭했는데 화면이 밀려 빗나간 경우 → 그 가구 회전 (뒤따르는 dblclick 은 무시)
          const repeat = repeatTapTarget(e);
          if (!repeat) {
            forgetTap();
            select(null);
          } else if (e.type === 'click') {
            rotateFurniture(repeat);
            rememberTap(repeat, e);
          }
        }}
      >
        <group position={[0, FLOOR_Y, 0]}>
          <SceneLighting />
          <RoomShell
            room={room}
            openings={openings}
            doorBlocked={doorBlocked}
            interior={interior}
            selectedId={selectedId}
            onSelect={select}
            showGuides={!sheetBusy}
          />
          <WallFrames3D room={room} frames={wallFrames} selectedId={selectedId} onSelect={select} showGuides={!sheetBusy} />
          <Decor room={room} openings={openings} furniture={furniture} interior={interior} hasFrames={wallFrames.length > 0} />
          {furniture.map((f) => (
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
          <SunBeams room={room} openings={openings} />
          <CaptureBridge room={room} openings={openings} furniture={furniture} />
        </group>
        <ShadowGate />
        <GroundShadows furniture={furniture} room={room} high={quality === 'high'} />
        <OrbitControls
          makeDefault
          target={VIEWS.persp.target}
          enableDamping
          dampingFactor={0.1}
          minDistance={2}
          maxDistance={16}
          maxPolarAngle={Math.PI / 2.05}
        />
        <CameraRig mode={view.mode} nonce={view.nonce} width={room.width} depth={room.depth} />
        <ShaderWarmup variant={quality} onReady={setCompiled} />
      </Canvas>

      {preparing && !sheetBusy && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-live="polite">
          <div className="flex items-center gap-2.5 rounded-full border border-slate-200 bg-white/90 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            3D 화면 준비 중...
          </div>
        </div>
      )}

      <div className="absolute right-3 top-3 flex gap-1 rounded-lg border border-slate-200 bg-white/90 p-1 shadow-sm backdrop-blur">
        {(Object.keys(VIEWS) as ViewMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setView((v) => ({ mode: m, nonce: v.nonce + 1 }))}
            className={`touch-target rounded-md px-2.5 py-1 text-xs font-medium transition ${
              view.mode === m ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {VIEWS[m].label}
          </button>
        ))}
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/80 px-2 py-1 text-[11px] text-slate-500 backdrop-blur">
        <span className="coarse:hidden">드래그: 회전 · 휠: 확대 · 우클릭 드래그: 이동</span>
        <span className="hidden coarse:inline">한 손가락: 회전 · 두 손가락: 확대·이동</span>
      </div>

      <div
        role="radiogroup"
        aria-label="3D 화질"
        className="absolute bottom-3 right-3 flex gap-0.5 rounded-lg border border-slate-200 bg-white/90 p-0.5 shadow-sm backdrop-blur"
      >
        {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => (
          <button
            key={q}
            type="button"
            role="radio"
            aria-checked={quality === q}
            onClick={() => setQuality(q)}
            className={`touch-target whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition ${
              quality === q ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {QUALITY_LABEL[q]}
          </button>
        ))}
      </div>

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
