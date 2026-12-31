import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, LightTone } from '../../types/layout';
import { Choices } from './InnerWallOptions';

const TONES: { id: LightTone; name: string; note: string; color: string }[] = [
  { id: 'warm', name: '전구색', note: '따뜻한 빛', color: '#FFD79A' },
  { id: 'cool', name: '주백색', note: '하얀 공부빛', color: '#F5FAFF' },
];

/** 책상 스탠드의 전원과 빛 색. 꺼 두면 빛 색은 고를 수 없음 */
export function LampOptions({ item, layout }: { item: Furniture; layout: 'panel' | 'line' }) {
  const setLamp = useLayoutStore((s) => s.setLamp);
  const on = item.isOn !== false;
  const line = layout === 'line';
  // 좁은 옆 패널에서는 설명을 아랫줄에
  const tones = TONES.map(({ id, name, note, color }) => ({
    id,
    hint: `${name} (${note})`,
    disabled: !on,
    label: (
      <span className={`flex items-center justify-center whitespace-nowrap ${line ? 'gap-1' : 'flex-col'}`}>
        <span className="flex items-center gap-1">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-300" style={{ backgroundColor: color }} />
          {name}
        </span>
        <span className="text-[10px] font-medium opacity-70">{note}</span>
      </span>
    ),
  }));
  return (
    <div data-lamp-options={on ? 'on' : 'off'} className="space-y-1.5">
      <div className={line ? 'flex items-center gap-2' : ''}>
        <span className={line ? 'w-8 shrink-0 text-[11px] font-semibold text-slate-500' : 'mb-1 block text-[10px] font-semibold text-slate-400'}>전원</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="스탠드 전원"
          onClick={() => setLamp(item.id, { isOn: !on })}
          className={`flex min-h-8 items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-semibold transition coarse:min-h-11 ${line ? 'min-w-0 flex-1' : 'w-full'} ${
            on ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-500'
          }`}
        >
          {on ? '켜짐 (ON)' : '꺼짐 (OFF)'}
          <span aria-hidden className={`ml-auto flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${on ? 'justify-end bg-amber-500' : 'justify-start bg-slate-300'}`}>
            <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
          </span>
        </button>
      </div>
      <Choices label="빛 색" options={tones} value={item.lightTone ?? 'warm'} onPick={(lightTone) => setLamp(item.id, { lightTone })} line={line} />
    </div>
  );
}
