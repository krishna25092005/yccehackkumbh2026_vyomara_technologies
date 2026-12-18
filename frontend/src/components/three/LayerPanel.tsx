import { useOpasStore } from "@/store/useOpasStore";
import { ORGAN_PROFILES } from "@/lib/referenceData";

/** Layers 1-7 from the outside in, each with an on/off switch and a visibility percentage. */
export function LayerPanel({ columns = 1 }: { columns?: 1 | 2 }) {
  const layers = useOpasStore((s) => s.layers);
  const toggleLayerVisible = useOpasStore((s) => s.toggleLayerVisible);
  const setLayerOpacity = useOpasStore((s) => s.setLayerOpacity);
  const organOnly = useOpasStore((s) => s.organOnly);
  const selectedOrgan = useOpasStore((s) => s.selectedOrgan);
  const showWholeBody = useOpasStore((s) => s.showWholeBody);
  const ordered = [...layers].sort((a, b) => a.levelNumber - b.levelNumber);
  const organName = ORGAN_PROFILES.find((o) => o.id === selectedOrgan)?.name;

  return (
    <div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
        <span className="font-semibold text-ink">Body layers, outside to inside</span>
        {organOnly && (
          <button
            type="button"
            onClick={showWholeBody}
            className="rounded-full bg-ink-black px-3 py-1 font-medium text-white"
          >
            Showing {organName} only. Back to whole body
          </button>
        )}
      </div>
      <ul
        className={`mt-2 grid gap-2 transition-opacity ${columns === 2 ? "sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-4" : ""} ${organOnly ? "opacity-55" : ""}`}
      >
        {ordered.map((layer) => {
          const percent = layer.visible ? layer.opacity : 0;
          return (
            <li
              key={layer.id}
              className={`grid items-center gap-x-2.5 gap-y-1 rounded-xl bg-surface px-3 py-2 text-xs ${
                columns === 2
                  ? "grid-cols-[auto_minmax(0,1fr)_2.5rem]"
                  : "grid-cols-[auto_minmax(0,1fr)_minmax(64px,0.9fr)_2.75rem]"
              }`}
            >
              <button
                type="button"
                role="switch"
                aria-checked={layer.visible}
                aria-label={`${layer.label} layer`}
                onClick={() => toggleLayerVisible(layer.id)}
                className={`tap-area relative h-5 w-9 rounded-full transition-colors ${layer.visible ? "bg-brand-600" : "bg-slate-300"}`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${layer.visible ? "translate-x-4" : ""}`}
                />
              </button>
              <span className="truncate font-medium text-ink" title={layer.systemName}>
                {layer.levelNumber}. {layer.label}
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={percent}
                aria-label={`${layer.label} visibility`}
                aria-valuetext={layer.visible ? `${percent}%` : "Off"}
                onChange={(e) => setLayerOpacity(layer.id, Number(e.target.value))}
                className={`w-full accent-brand-600 ${columns === 2 ? "order-last col-span-3" : ""}`}
              />
              <span className="text-right tabular-nums text-ink-soft">
                {layer.visible ? `${percent}%` : "Off"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
