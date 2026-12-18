import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { impactLabel, useOrganImpact } from "@/lib/organImpact";
import { ORGAN_PROFILES } from "@/lib/referenceData";
import { readTwinSettings, writeTwinSettings } from "@/lib/viewSettings";
import { useOpasStore } from "@/store/useOpasStore";
import type { LevelId, OrganId } from "@/types/opas";
import { AnatomicalLayer, SkinLayer } from "./AnatomicalLayer";
import { LEVELS, organLevel, type Quality } from "./manifest";
import { CameraRig, FOV, Pedestal, StudioLight, type RigApi } from "./SceneRig";

class LayerBoundary extends Component<
  { label: string; onError: (label: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError(this.props.label);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function LoadingBadge() {
  const { active, loaded, total } = useProgress();
  if (!active) return null;
  return (
    <p role="status" className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-xs text-ink-soft">
      <span className="rounded-full bg-white/90 px-3 py-1.5 shadow-sm">
        Loading anatomy {loaded}/{total}
      </span>
    </p>
  );
}

function initialQuality(): Quality {
  const weak =
    window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 4) < 8;
  return weak ? "lite" : "hd";
}

const chip = "shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors";
const on = `${chip} bg-ink-black text-white`;
const off = `${chip} bg-white text-ink-soft hover:text-ink`;

const PREVIEW: Partial<Record<LevelId, number>> = {
  level1: 0.2, level2: 0.3, level4: 0.95, level5: 0.95, level6: 0.95, level7: 0.6,
};

export interface HumanTwinProps {
  /** "preview" is a slowly turning body without controls, for the landing page.
   *  "organ" shows one fixed organ alone, whatever the rest of the page has selected. */
  mode?: "full" | "preview" | "organ";
  /** The organ to show when `mode` is "organ". */
  organ?: OrganId;
  /** Kept for compatibility; floating callout boxes are disabled. */
  callouts?: boolean;
  /** Frame head down to shoulders (Hero showcase). */
  bust?: boolean;
  /** Rotate smoothly on page scroll. */
  scrollRotate?: boolean;
}

export default function HumanTwinCanvas({ mode = "full", organ: fixedOrgan, bust = false, scrollRotate = false }: HumanTwinProps) {
  const full = mode === "full";
  const layers = useOpasStore((s) => s.layers);
  const selectedOrgan = useOpasStore((s) => s.selectedOrgan);
  const organOnly = useOpasStore((s) => s.organOnly);
  const inBody = useOpasStore((s) => s.organInBody) && full;
  const isolateOrgan = useOpasStore((s) => s.isolateOrgan);
  const showWholeBody = useOpasStore((s) => s.showWholeBody);
  const setOrganInBody = useOpasStore((s) => s.setOrganInBody);
  // Saved settings win over the device guess; the preview is always lite.
  const [quality, setQuality] = useState<Quality>(() =>
    full ? (readTwinSettings().quality ?? initialQuality()) : "lite",
  );
  const [failed, setFailed] = useState<string[]>([]);
  const [spin, setSpin] = useState(() => (full ? (readTwinSettings().animate ?? false) : false));

  /** Turning is a setting, so it survives a reload, including when a drag stops it. */
  function changeSpin(next: boolean) {
    setSpin(next);
    if (full) writeTwinSettings({ animate: next });
  }
  const rig = useRef<RigApi | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const view = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    view.observe(el);
    return () => view.disconnect();
  }, []);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const turning = full ? spin : onScreen && !reducedMotion; // the preview rests while scrolled away

  const organ = mode === "organ" ? (fixedOrgan ?? null) : full && organOnly ? selectedOrgan : null;
  // Which compartments this pathogen reaches. The landing-page preview has no
  // pathogen context, so it stays untinted and skips the solve.
  const impact = useOrganImpact(mode !== "preview");
  const organName = ORGAN_PROFILES.find((o) => o.id === selectedOrgan)?.name;
  const skin = layers.find((l) => l.id === "level1");
  const solidSkin = Boolean(skin?.visible && skin.opacity >= 100);

  /** How strongly a layer shows right now; 0 keeps it unloaded. */
  function strength(id: LevelId): number {
    if (!full && mode !== "organ") return PREVIEW[id] ?? 0;
    if (organ) return id === organLevel(organ) ? 1 : id === "level1" && inBody ? 0.14 : 0;
    const layer = layers.find((l) => l.id === id);
    if (!layer?.visible || (solidSkin && id !== "level1")) return 0; // nothing shows through solid skin
    return layer.opacity / 100;
  }

  return (
    <div ref={box} className="relative flex h-full w-full flex-col">
      {full && (
        <div className="no-scrollbar z-10 flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto px-3 pb-1 pt-3 sm:pointer-events-none sm:absolute sm:inset-y-3 sm:left-auto sm:right-3 sm:flex-col sm:items-end sm:justify-center sm:overflow-visible sm:px-0 sm:pb-10 sm:pt-0">
          <button
            type="button"
            aria-pressed={!organ}
            className={`${organ ? off : on} shadow-soft sm:pointer-events-auto`}
            onClick={showWholeBody}
          >
            Whole body
          </button>
          {ORGAN_PROFILES.map((o) => {
            const hit = impact[o.id].level !== "none";
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={organ === o.id}
                aria-label={hit ? `${o.name}, ${impactLabel(impact[o.id].level).toLowerCase()}` : o.name}
                className={`${organ === o.id ? on : off} inline-flex items-center gap-1.5 shadow-soft sm:pointer-events-auto`}
                onClick={() => isolateOrgan(o.id)}
              >
                {hit && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: impact[o.id].color }}
                  />
                )}
                {o.name}
              </button>
            );
          })}
          {organ && (
            <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-soft sm:pointer-events-auto sm:ml-0 sm:mt-1">
              <input
                type="checkbox"
                checked={inBody}
                onChange={(e) => setOrganInBody(e.target.checked)}
                className="accent-brand-600"
              />
              Show body outline
            </label>
          )}
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <Canvas
          frameloop="demand"
          dpr={[1, 2]}
          camera={{ fov: FOV, near: 0.01, far: 30, position: [0, 0.86, 4] }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          fallback={<p className="p-6 text-sm text-ink-soft">This browser cannot show 3D (WebGL is off).</p>}
        >
          <StudioLight />
          <CameraRig
            sideInset={full ? 110 : 0}
            organ={organ}
            inBody={inBody}
            bust={bust}
            scrollRotate={scrollRotate}
            spin={turning && !scrollRotate}
            wheelZoom={full}
            api={rig}
            onUserMove={() => changeSpin(false)}
          />
          {full && !organ && <Pedestal />}
          {LEVELS.map((level) => {
            const opacity = strength(level.id);
            if (opacity <= 0) return null;
            const Layer = level.id === "level1" ? SkinLayer : AnatomicalLayer;
            return (
              <LayerBoundary
                key={`${level.id}-${quality}`}
                label={level.label}
                onError={(label) => setFailed((f) => [...new Set([...f, label])])}
              >
                <Suspense fallback={null}>
                  <Layer
                    level={level}
                    url={level.urls[quality]}
                    opacity={opacity}
                    onlyOrgan={organ && level.id !== "level1" ? organ : null}
                    impact={mode === "preview" ? undefined : impact}
                    onPick={full && !organ ? isolateOrgan : undefined}
                  />
                </Suspense>
              </LayerBoundary>
            );
          })}
        </Canvas>

        {/* The small fixed-organ preview carries no controls, so it says in words what the red means. */}
        {mode === "organ" && organ && impact[organ].level !== "none" && (
          <span
            className="pointer-events-none absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
            style={{ backgroundColor: impact[organ].color }}
          >
            {impactLabel(impact[organ].level)}
          </span>
        )}

        {full && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
            {(failed.length > 0 || organ) && (
              <p aria-live="polite" className="text-center text-xs text-ink-soft">
                {failed.length > 0
                  ? `Could not load: ${failed.join(", ")}.`
                  : `Showing ${organName} only, ${impactLabel(impact[organ!].level).toLowerCase()} (peak load ${impact[organ!].load.toFixed(2)})`}
              </p>
            )}
            <div
              role="toolbar"
              aria-label="3D view controls"
              className="pointer-events-auto flex max-w-full flex-nowrap items-center justify-center gap-1 rounded-full bg-white p-1 shadow-soft"
            >
              <label
                title="Turn the body slowly"
                className={`${off} inline-flex cursor-pointer items-center gap-1.5`}
              >
                <input
                  type="checkbox"
                  checked={spin}
                  onChange={(e) => changeSpin(e.target.checked)}
                  className="h-3.5 w-3.5 accent-brand-600"
                />
                <RotateCw className="h-4 w-4" aria-hidden />
                <span className="hidden min-[480px]:inline">Animate</span>
              </label>
              <button type="button" aria-label="Zoom out" onClick={() => rig.current?.zoom(1.3)} className={off}>
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Zoom in" onClick={() => rig.current?.zoom(0.77)} className={off}>
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  changeSpin(false);
                  rig.current?.reset();
                }}
                aria-label="Reset view"
                className={`${off} inline-flex items-center gap-1.5`}
              >
                <RotateCcw className="h-4 w-4" aria-hidden /> <span className="hidden min-[480px]:inline">Reset</span>
              </button>
              <button
                type="button"
                aria-pressed={quality === "hd"}
                title="HD needs a stronger graphics card"
                onClick={() => {
                  setFailed([]);
                  setQuality((q) => {
                    const next = q === "hd" ? "lite" : "hd";
                    writeTwinSettings({ quality: next });
                    return next;
                  });
                }}
                className={quality === "hd" ? on : off}
              >
                HD
              </button>
            </div>
          </div>
        )}
        {full && <LoadingBadge />}
      </div>
    </div>
  );
}
