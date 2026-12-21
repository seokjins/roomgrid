import { ContactShadows, OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { ACESFilmicToneMapping, type Vector3 } from 'three';
import { useConflicts } from '../../hooks/useConflicts';
import { computeSun } from '../../lib/sun';
import { forgetTap, rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { useLayoutStore } from '../../store/layoutStore';
import { useSheetStore } from '../../store/sheetStore';
import { useUiStore } from '../../store/uiStore';
import type { Furniture, Room } from '../../types/layout';
import { CaptureBridge } from './CaptureBridge';
import { Decor } from './Decor';
import { Furniture3D } from './Furniture3D';
import { DECOR_LAYER, PICK_LAYER } from './parts';
import { RoomShell } from './RoomShell';
import { SceneLighting } from './SceneLighting';

const EXPOSURE = 1.15;
/**
 * 방 전체를 살짝 내려 둔다. drei ContactShadows 의 블러 판은 월드 원점(y=0)에 고정이라
 * 그림자 카메라가 원점보다 아래에 있어야 블러가 적용된다. (그림자 판은 바닥·러그 위에 위치)
 */
const FLOOR_Y = -0.02;

/**
 * 가구 밑 접지 그림자(AO). frames={1} 로 한 번만 굽고,
 * 가구 배열이 바뀌어 다시 렌더될 때마다 drei 내부 카운터가 초기화되어 한 번 더 굽는다
 * → 매 프레임 비용 없이 2D 편집과 실시간 동기화.
 */
function GroundShadows({ furniture, room }: { furniture: Furniture[]; room: Room }) {
  // furniture·room 은 다시 굽는 시점을 정하는 용도 (값이 바뀌면 이 컴포넌트가 다시 렌더됨)
  void furniture;
  // 방 바닥 + 여유 1m 만 덮어 해상도를 방 크기에 맞게 사용
  const scale = Math.ceil(Math.max(room.width, room.depth) / 100) + 1;
  return (
    <ContactShadows
      position={[0, FLOOR_Y + 0.012, 0]}
      opacity={0.65}
      blur={1.8}
      scale={scale}
      far={6}
      resolution={1024}
      color="#1c1b22"
      frames={1}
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
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const interior = useLayoutStore((s) => s.interior);
  const { conflictIds, doorBlocked } = useConflicts();
  const sheetBusy = useSheetStore((s) => s.busy);
  // [2D] 화면에서는 3D 패널이 숨겨지므로 렌더 루프를 멈춰 태블릿 배터리·발열 절약
  const hidden = useUiStore((s) => s.view === '2d');
  const [view, setView] = useState<{ mode: ViewMode; nonce: number }>({ mode: 'persp', nonce: 0 });

  return (
    <div className="relative h-full w-full overflow-hidden">
      <SkyBackdrop />
      <Canvas
        frameloop={hidden && !sheetBusy ? 'never' : 'always'}
        shadows="soft"
        dpr={[1, 2]}
        // preserveDrawingBuffer: 4컷 시트 캡처 시 드로잉 버퍼가 비워져 검은/빈 화면이 찍히는 것 방지
        gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: EXPOSURE }}
        camera={{ position: VIEWS.persp.position, fov: 42, near: 0.1, far: 100 }}
        onCreated={({ gl, camera, raycaster }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = EXPOSURE;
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
          <Decor room={room} openings={openings} furniture={furniture} interior={interior} />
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
          <CaptureBridge room={room} openings={openings} furniture={furniture} />
        </group>
        <GroundShadows furniture={furniture} room={room} />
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
      </Canvas>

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
