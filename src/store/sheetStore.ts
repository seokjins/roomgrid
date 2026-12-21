import { create } from 'zustand';
import { getFloor, getLight, getWall } from '../data/interiorCatalog';
import { getCoaching } from '../lib/coaching';
import { getConflicts } from '../lib/diagnostics';
import { PASSAGE_LEVEL_LABEL, minPassage } from '../lib/passage';
import { capturePlan } from '../lib/planCapture';
import { roomArea } from '../lib/roomSize';
import { CELL_H, CELL_W, composeSheet, dateStamp, downloadCanvas, type SheetInfo } from '../lib/sheet';
import { FACING_LABEL, computeSun, formatHour, mainWindowFacing } from '../lib/sun';
import { getViewCapturer, nextFrames } from '../lib/viewCapture';
import { useCloudStore } from './cloudStore';
import { useLayoutStore } from './layoutStore';

/** 3D 컷은 카드보다 1.5배 크게 렌더 후 축소 → 가장자리 계단 현상 감소 */
const SUPERSAMPLE = 1.5;

interface SheetState {
  busy: boolean;
  /** 2D + 3D 3컷을 찍어 2×2 시트 PNG 로 저장 */
  exportSheet: () => Promise<void>;
}

function buildInfo(): SheetInfo {
  const s = useLayoutStore.getState();
  const { room, openings, furniture, interior, facing, hour } = s;
  const area = roomArea(room);
  const sun = computeSun(hour, facing);
  const now = new Date();
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

  const conflicts = getConflicts(room, openings, furniture);
  const passage = minPassage(room, furniture);
  const coaching = getCoaching(room, openings, furniture, facing);

  return {
    dimensions: `${room.width}×${room.depth}cm · ${area.m2}㎡ / ${area.pyeong}평 · 천장고 ${room.wallHeight}cm`,
    finishes: `바닥 ${getFloor(interior.floorId).name} · 벽 ${getWall(interior.wallId).name} · 조명 ${getLight(interior.lightId).name}`,
    context: `창 ${FACING_LABEL[mainWindowFacing(openings, facing)]} · ${formatHour(hour)} ${sun.phase.label} · ${s.title} (배치안 ${s.optionName}) · ${date} 저장`,
    diagnosis:
      conflicts.length === 0
        ? { ok: true, text: '충돌 0건 · 가구 겹침 없음 · 문 스윙 확보' }
        : { ok: false, text: `충돌 ${conflicts.length}건 · ${conflicts.map((c) => c.message).join(', ')}` },
    passage: passage
      ? {
          value: `${passage.width}cm · ${PASSAGE_LEVEL_LABEL[passage.level]}`,
          detail: `${passage.from} ↔ ${passage.to}`,
          color: passage.level === 'roomy' ? 'green' : passage.level === 'ok' ? 'amber' : 'red',
        }
      : { value: '제한 없음', detail: '통로를 막는 가구가 없어요', color: 'muted' },
    coaching:
      coaching.length === 0
        ? { ok: true, title: '채광·외풍 양호', text: '창가 눈부심·외풍 위험 배치가 없어요' }
        : {
            ok: false,
            title: coaching.length > 1 ? `${coaching[0].title} 외 ${coaching.length - 1}건` : coaching[0].title,
            text: coaching[0].tip,
          },
  };
}

export const useSheetStore = create<SheetState>()((set, get) => ({
  busy: false,

  exportSheet: async () => {
    if (get().busy) return;
    const { showToast } = useCloudStore.getState();
    const capture = getViewCapturer();
    if (!capture) {
      showToast('error', '3D 화면이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.');
      return;
    }

    set({ busy: true });
    const layout = useLayoutStore.getState();
    const prevSelected = layout.selectedId;
    try {
      // 선택 강조선 없이 깔끔하게 찍도록 선택 해제 후 화면 반영 대기
      if (prevSelected) layout.select(null);
      await nextFrames(2);

      const plan = await capturePlan(CELL_W, CELL_H);
      const w = Math.round(CELL_W * SUPERSAMPLE);
      const h = Math.round(CELL_H * SUPERSAMPLE);
      const [persp, top, corner] = await capture([
        { kind: 'persp', width: w, height: h },
        { kind: 'top', width: w, height: h },
        { kind: 'corner', width: w, height: h },
      ]);

      const { hour, facing } = useLayoutStore.getState();
      const sun = computeSun(hour, facing);
      const backdrop = { top: sun.backgroundTop, bottom: sun.backgroundBottom };
      const sheet = composeSheet(
        [
          { no: '01', title: '2D 평면도', caption: 'FLOOR PLAN', image: plan },
          { no: '02', title: '3D 투시도', caption: 'PERSPECTIVE', image: persp, backdrop },
          { no: '03', title: '3D 탑뷰', caption: 'TOP VIEW', image: top, backdrop },
          // 코너뷰는 실내 천장이 있어 배경이 거의 안 보이지만, 가장자리용으로 같은 배경 사용
          { no: '04', title: '3D 코너뷰', caption: 'CORNER VIEW', image: corner, backdrop },
        ],
        buildInfo(),
      );
      const filename = `roomgrid-sheet-${dateStamp()}.png`;
      await downloadCanvas(sheet, filename);
      showToast('success', `${filename} 저장 완료`);
    } catch (err) {
      console.error(err);
      showToast('error', '시트를 만들지 못했어요. 다시 시도해 주세요.');
    } finally {
      const s = useLayoutStore.getState();
      if (prevSelected && s.furniture.some((f) => f.id === prevSelected)) s.select(prevSelected);
      set({ busy: false });
    }
  },
}));
