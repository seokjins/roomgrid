import { CATALOG_ORDER, FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { useLayoutStore } from '../../store/layoutStore';

export function Palette() {
  const addFurniture = useLayoutStore((s) => s.addFurniture);

  return (
    <div className="grid grid-cols-2 gap-1.5 min-[480px]:grid-cols-3 sm:grid-cols-1">
      <p className="col-span-full px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">가구 추가</p>
      {CATALOG_ORDER.map((type) => {
        const item = FURNITURE_CATALOG[type];
        return (
          <button
            key={type}
            type="button"
            onClick={() => addFurniture(type)}
            className="group flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left transition hover:border-indigo-300 hover:bg-indigo-50/50"
          >
            <span
              className="h-7 w-7 shrink-0 rounded-md border border-slate-300"
              style={{ backgroundColor: item.fill }}
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-700 group-hover:text-indigo-700">{item.label}</span>
              <span className="block text-[11px] text-slate-400">
                {item.w}×{item.d} cm
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
