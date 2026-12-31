import { DEFAULT_CURTAIN, accentShownColor, floorColorLabel, floorShownColor, getCeilingLight, getFloor, getLight, getTreatment, getWall, wallColors, wallShownColor } from '../data/interiorCatalog';
import { getCoaching } from './coaching';
import { colorLabel } from './colors';
import { getConflicts } from './diagnostics';
import { WALL_PLAN_LABEL, treatmentOf } from './openings';
import { curtainStateOf, hasBlackout, isCurtain } from './treatments';
import type { WindowOpening } from '../types/layout';
import { spaceRect } from './veranda';
import { PASSAGE_LEVEL_LABEL, minPassage } from './passage';
import { loadAppIcon } from './appIcon';
import { capturePlan } from './planCapture';
import { roomArea } from './roomSize';
import { saveImage } from './saveImage';
import { CELL_H, CELL_W, composeSheet, fileStamp, labelArea, type SheetInfo } from './sheet';
import { FACING_LABEL, computeSun, formatHour, wallFacing } from './sun';
import { getViewCapturer, nextFrames } from './viewCapture';
import { useCloudStore } from '../store/cloudStore';
import { selectRoomOpenings, useLayoutStore } from '../store/layoutStore';
import { useUiStore } from '../store/uiStore';

/** 3D 컷은 카드보다 1.5배 크게 렌더 후 축소 → 가장자리 계단 현상 감소 */
const SUPERSAMPLE = 1.5;
const PLAN_LABEL = { no: '01', title: '2D 평면도', caption: 'FLOOR PLAN' };
/** 3D 장면이 붙기를 기다리는 최대 프레임 수 (60Hz 에서 약 10초) */
const READY_FRAMES = 600;

function buildInfo(): SheetInfo {
  const s = useLayoutStore.getState();
  const { room, furniture, wallFrames, interior, facing, hour, veranda } = s;
  const openings = selectRoomOpenings(s);
  const accent = interior.accentWall;
  const area = roomArea(room);
  const sun = computeSun(hour, facing);
  const now = new Date();
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

  const conflicts = getConflicts(room, openings, furniture, wallFrames);
  const passage = minPassage(room, furniture, openings);
  const coaching = getCoaching(room, openings, furniture, facing);
  // 창마다 스타일이 다르면 모두 적음 (커튼이 없는 창은 빼고)
  const treatments = [...new Set(openings.map((o) => (o.kind === 'window' ? treatmentOf(o) : 'none')))].filter((t) => t !== 'none');

  const curtains = openings.filter((o): o is WindowOpening => o.kind === 'window' && isCurtain(treatmentOf(o)));
  const drawn = curtains.some((o) => curtainStateOf(o) === 'closed') ? '닫힘' : curtains.some((o) => curtainStateOf(o) === 'half') ? '반열림' : '';
  const dyed = curtains.find((o) => hasBlackout(treatmentOf(o)));

  const windows = [...new Set(openings.flatMap((o) => (o.kind === 'window' ? [FACING_LABEL[wallFacing(o.wall, facing)]] : [])))];

  return {
    dimensions: `${room.width}×${room.depth}cm${veranda ? ` + 베란다 ${veranda.depth}cm` : ''} · ${area.m2}㎡ / ${area.pyeong}평 · 천장고 ${room.wallHeight}cm`,
    finishes: [
      { text: `바닥 ${getFloor(interior.floorId).name} (${floorColorLabel(interior)})`, color: floorShownColor(interior) },
      { text: `벽 ${getWall(interior.wallId).name} (${colorLabel(interior.wallColor, wallColors(interior.wallId))})`, color: wallShownColor(interior) },
      ...(accent
        ? [{ text: `포인트월 ${WALL_PLAN_LABEL[accent.wall]} ${getWall(accent.wallId).name} (${colorLabel(accent.color, wallColors(accent.wallId))})`, color: accentShownColor(accent) }]
        : []),
      { text: `조명 ${getCeilingLight(interior.ceilingLight).short}${interior.coveOn ? '·간접등' : ''} ${getLight(interior.lightId).name}` },
      ...(treatments.length ? [{ text: `창 ${treatments.map((t) => getTreatment(t).short).join('·')}${drawn ? ` (${drawn})` : ''}`, ...(dyed && { color: dyed.curtainColor ?? DEFAULT_CURTAIN }) }] : []),
    ],
    context: `${windows.length ? `창 ${windows.join('·')}` : '창 없음'} · ${formatHour(hour)} ${sun.phase.label} · ${s.title} · ${date} 저장`,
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
        ? { ok: true, title: '채광·외풍·소음 양호', text: '창가 눈부심·외풍·소음 위험 배치가 없어요' }
        : {
            ok: false,
            title: coaching.length > 1 ? `${coaching[0].title} 외 ${coaching.length - 1}건` : coaching[0].title,
            text: coaching[0].tip,
          },
  };
}

/** 2D + 3D 3컷을 찍어 2×2 시트 PNG 로 저장. 부르는 동안 sheetStore 의 busy 가 켜져 있어야 함 */
export async function exportSheet(): Promise<void> {
  const { showToast } = useCloudStore.getState();
  // 2D만·3D만 보기 중이면 숨은 쪽을 찍을 수 있게 잠시 분할 화면으로 전환 (끝나면 원래대로)
  const ui = useUiStore.getState();
  const prevView = ui.view;
  const switched = prevView !== 'split';
  if (switched) useUiStore.setState({ view: 'split' });
  const capture = await waitForCapturer(switched);
  if (!capture) {
    if (prevView !== 'split') useUiStore.setState({ view: prevView });
    showToast('error', '3D 화면이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.');
    return;
  }

  await waitForLayout();
  const layout = useLayoutStore.getState();
  const prevSelected = layout.selectedId;
  try {
    // 선택 강조선 없이 깔끔하게 찍도록 선택 해제 후 화면 반영 대기
    if (prevSelected) layout.select(null);
    await nextFrames(2);

    const icon = loadAppIcon();
    const plan = await capturePlan(spaceRect(useLayoutStore.getState().room, useLayoutStore.getState().veranda), { w: CELL_W, h: CELL_H }, labelArea(PLAN_LABEL));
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
        { ...PLAN_LABEL, image: plan },
        { no: '02', title: '3D 투시도', caption: 'PERSPECTIVE', image: persp, backdrop },
        { no: '03', title: '3D 탑뷰', caption: 'TOP VIEW', image: top, backdrop },
        // 천장까지 닫힌 실내뷰의 '코너 광각 1' 구도. 고른 조명·커튼이 그대로 담기고, 고화질이면 접촉 음영·빛 번짐까지 들어감
        { no: '04', title: '3D 실내뷰', caption: 'INTERIOR VIEW', image: corner, backdrop },
      ],
      buildInfo(),
      await icon,
    );
    await saveImage(sheet, `roomgrid-4cut-${fileStamp()}.png`);
  } catch (err) {
    console.error(err);
    showToast('error', '시트를 만들지 못했어요. 다시 시도해 주세요.');
  } finally {
    const s = useLayoutStore.getState();
    if (prevSelected && (prevSelected === s.veranda?.id || [s.furniture, s.openings, s.wallFrames].some((list) => list.some((x) => x.id === prevSelected)))) s.select(prevSelected);
    if (prevView !== 'split') useUiStore.setState({ view: prevView });
  }
}

/** 공유 링크를 막 연 직후처럼 배치를 불러오는 중이면 끝날 때까지 대기 (2D 와 3D 가 서로 다른 배치로 찍히지 않게) */
async function waitForLayout() {
  if (useCloudStore.getState().status !== 'loading') return;
  for (let i = 0; i < READY_FRAMES && useCloudStore.getState().status === 'loading'; i++) await nextFrames(1);
  await nextFrames(4);
}

/**
 * 3D 캡처 함수가 준비될 때까지 대기 (화면을 막 열어 3D 가 아직 만들어지는 중에 저장을 눌러도 실패하지 않도록).
 * 숨겨 두었던 3D 캔버스도 다시 보일 때 크기를 잰 뒤에야 장면이 붙으므로 몇 프레임이 걸림.
 * settle: 화면 구성을 막 바꾼 경우, 캔버스 크기 조정·첫 렌더가 끝나도록 조금 더 대기
 */
async function waitForCapturer(settle: boolean) {
  for (let i = 0; i <= READY_FRAMES; i++) {
    const c = getViewCapturer();
    if (c) {
      if (settle) await nextFrames(4);
      return c;
    }
    await nextFrames(1);
  }
  return null;
}
