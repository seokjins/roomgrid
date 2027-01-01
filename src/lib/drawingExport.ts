import { selectRoomOpenings, useLayoutStore } from '../store/layoutStore';
import { useCloudStore } from '../store/cloudStore';
import { loadAppIcon } from './appIcon';
import { drawBlueprint } from './blueprint/draw';
import { numberItems } from './blueprint/items';
import { waitForLayout } from './layoutReady';
import { saveExportedImage } from './saveImage';
import { dateStamp } from './sheet';

/** 지금 방의 치수 도면을 그려 PNG 한 장으로 저장. 화면을 찍지 않으므로 2D·3D 어느 화면에서든 그대로 됨 */
export async function exportDrawing(): Promise<void> {
  try {
    await waitForLayout();
    const s = useLayoutStore.getState();
    const { room, furniture, wallFrames: frames, veranda, entryway, title } = s;
    const date = new Date();
    const [icon] = await Promise.all([loadAppIcon(), document.fonts?.ready]);
    const canvas = await drawBlueprint(
      { title, date, room, openings: selectRoomOpenings(s), furniture, frames, veranda, entryway, items: numberItems(room, furniture, frames) },
      icon,
      getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    );
    await saveExportedImage(canvas, `RoomGrid_plan_${room.width}x${room.depth}_${dateStamp(date)}.png`);
  } catch (err) {
    console.error(err);
    useCloudStore.getState().showToast('error', '치수 도면을 만들지 못했어요. 다시 시도해 주세요.');
  }
}
