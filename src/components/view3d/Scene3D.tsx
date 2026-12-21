import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import type { Vector3 } from 'three';
import { useConflicts } from '../../hooks/useConflicts';
import { useLayoutStore } from '../../store/layoutStore';
import { Furniture3D } from './Furniture3D';
import { RoomShell } from './RoomShell';

type ViewMode = 'persp' | 'top' | 'corner';

const VIEWS: Record<ViewMode, { label: string; position: [number, number, number]; target: [number, number, number] }> = {
  persp: { label: '투시', position: [0.6, 4.2, 5.4], target: [0, 0.6, 0] },
  top: { label: '탑뷰', position: [0, 7.5, 0.01], target: [0, 0, 0] },
  corner: { label: '코너', position: [4.6, 3.4, -3.8], target: [0, 0.6, 0] },
};

type ControlsLike = { target: Vector3; update: () => void };

/** 시점 프리셋이 바뀌면 카메라와 OrbitControls 타깃을 이동 */
function CameraRig({ mode, nonce }: { mode: ViewMode; nonce: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;

  useEffect(() => {
    const v = VIEWS[mode];
    camera.position.set(...v.position);
    if (controls) {
      controls.target.set(...v.target);
      controls.update();
    } else {
      camera.lookAt(...v.target);
    }
  }, [mode, nonce, camera, controls]);

  return null;
}

export function Scene3D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const furniture = useLayoutStore((s) => s.furniture);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const { conflictIds, doorBlocked } = useConflicts();
  const [view, setView] = useState<{ mode: ViewMode; nonce: number }>({ mode: 'persp', nonce: 0 });

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: VIEWS.persp.position, fov: 42, near: 0.1, far: 100 }}
        onPointerMissed={() => select(null)}
      >
        <color attach="background" args={['#f8fafc']} />
        <hemisphereLight args={['#ffffff', '#e2e8f0', 0.9]} />
        <ambientLight intensity={0.25} />
        <directionalLight
          castShadow
          position={[2.5, 6, 3.5]}
          intensity={1.4}
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-4}
          shadow-camera-right={4}
          shadow-camera-top={4}
          shadow-camera-bottom={-4}
          shadow-bias={-0.0005}
        />
        <RoomShell room={room} openings={openings} doorBlocked={doorBlocked} />
        {furniture.map((f) => (
          <Furniture3D
            key={f.id}
            item={f}
            room={room}
            selected={f.id === selectedId}
            conflict={conflictIds.has(f.id)}
            onSelect={select}
          />
        ))}
        <OrbitControls
          makeDefault
          target={VIEWS.persp.target}
          enableDamping
          dampingFactor={0.1}
          minDistance={2}
          maxDistance={12}
          maxPolarAngle={Math.PI / 2.05}
        />
        <CameraRig mode={view.mode} nonce={view.nonce} />
      </Canvas>

      <div className="absolute right-3 top-3 flex gap-1 rounded-lg border border-slate-200 bg-white/90 p-1 shadow-sm backdrop-blur">
        {(Object.keys(VIEWS) as ViewMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setView((v) => ({ mode: m, nonce: v.nonce + 1 }))}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              view.mode === m ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {VIEWS[m].label}
          </button>
        ))}
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/80 px-2 py-1 text-[11px] text-slate-500 backdrop-blur">
        드래그: 회전 · 휠: 확대 · 우클릭 드래그: 이동
      </div>
    </div>
  );
}
