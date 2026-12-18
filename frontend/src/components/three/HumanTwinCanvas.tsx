import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { ORGAN_PROFILES } from "@/lib/referenceData";
import { useOpasStore } from "@/store/useOpasStore";
import type { LevelId, OrganId } from "@/types/opas";
import { AnatomicalLayer, SkinLayer } from "./AnatomicalLayer";
import { LEVELS, MODEL_CREDIT, organLevel, type Quality } from "./manifest";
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

const chip = "rounded-full px-3 py-1.5 text-xs font-medium transition-colors";
const on = `${chip} bg-ink-black text-white`;
const off = `${chip} bg-white text-ink-soft hover:text-ink`;

// Organ shortcuts aligned to each anatomical region's vertical height with leader pointers.
const CALLOUTS: { organ: OrganId; note: string; side: "left" | "right"; place: string }[] = [
  { organ: "nasal", note: "Upper airway", side: "left", place: "left-3 sm:left-6 top-[16%]" },
  { organ: "lung", note: "Lower airway", side: "left", place: "left-3 sm:left-6 top-[29%]" },
  { organ: "liver", note: "Hepatobiliary", side: "left", place: "left-3 sm:left-6 top-[40%]" },
  { organ: "cns", note: "Central nervous", side: "right", place: "right-3 sm:right-6 top-[14%]" },
  { organ: "gut", note: "Gastrointestinal", side: "right", place: "right-3 sm:right-6 top-[44%]" },
];

const PREVIEW: Partial<Record<LevelId, number>> = {
  level1: 0.2, level2: 0.3, level4: 0.95, level5: 0.95, level6: 0.95, level7: 0.6,
};

export interface HumanTwinProps {
  /** "preview" is a slowly turning body without controls, for the landing page.
   *  "organ" shows one fixed organ alone, whatever the rest of the page has selected. */
  mode?: "full" | "preview" | "organ";
  /** The organ to show when `mode` is "organ". */
  organ?: OrganId;
  /** Put the organ buttons around the body when there is room. */
  callouts?: boolean;
  /** Frame head down to shoulders (Hero showcase). */
  bust?: boolean;
  /** Rotate smoothly on page scroll. */
  scrollRotate?: boolean;
}

export default function HumanTwinCanvas({ mode = "full", organ: fixedOrgan, callouts = false, bust = false, scrollRotate = false }: HumanTwinProps) {
  const full = mode === "full";
  const layers = useOpasStore((s) => s.layers);
  const selectedOrgan = useOpasStore((s) => s.selectedOrgan);
  const organOnly = useOpasStore((s) => s.organOnly);
  const inBody = useOpasStore((s) => s.organInBody) && full;
  const isolateOrgan = useOpasStore((s) => s.isolateOrgan);
  const showWholeBody = useOpasStore((s) => s.showWholeBody);
  const setOrganInBody = useOpasStore((s) => s.setOrganInBody);
  const [quality, setQuality] = useState<Quality>(() => (full ? initialQuality() : "lite"));
  const [failed, setFailed] = useState<string[]>([]);
  const [spin, setSpin] = useState(false);
  const rig = useRef<RigApi | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setWide(el.clientWidth >= 480));
    resize.observe(el);
    const view = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    view.observe(el);
    return () => {
      resize.disconnect();
      view.disconnect();
    };
  }, []);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const turning = full ? spin : onScreen && !reducedMotion; // the preview rests while scrolled away
  const labels = callouts && wide;

  const organ = mode === "organ" ? (fixedOrgan ?? null) : full && organOnly ? selectedOrgan : null;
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
    <div ref={box} className="relative h-full w-full">
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: 0.01, far: 30, position: [0, 0.86, 4] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        fallback={<p className="p-6 text-sm text-ink-soft">This browser cannot show 3D (WebGL is off).</p>}
      >
        <StudioLight />
        <CameraRig
          sideInset={labels ? 92 : 0}
          organ={organ}
          inBody={inBody}
          bust={bust}
          scrollRotate={scrollRotate}
          spin={turning && !scrollRotate}
          wheelZoom={full}
          api={rig}
          onUserMove={() => setSpin(false)}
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
                  onPick={full && !organ ? isolateOrgan : undefined}
                />
              </Suspense>
            </LayerBoundary>
          );
        })}
      </Canvas>

      {full && (
        <>
          <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
            <button type="button" aria-pressed={!organ} className={organ ? off : on} onClick={showWholeBody}>
              Whole body
            </button>
            {ORGAN_PROFILES.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={organ === o.id}
                className={`${organ === o.id ? on : off} ${labels ? "hidden" : ""}`}
                onClick={() => isolateOrgan(o.id)}
              >
                {o.name}
              </button>
            ))}
            {organ && (
              <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-ink">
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

          {labels &&
            !organ &&
            CALLOUTS.map(({ organ: id, note, side, place }) => (
              <button
                key={id}
                type="button"
                aria-pressed={organ === id}
                onClick={() => isolateOrgan(id)}
                className={`group absolute w-[7.25rem] rounded-2xl px-3 py-2 text-left text-[11px] shadow-soft transition-colors ${place} ${
                  organ === id ? "bg-ink-black text-white" : "bg-white/95 text-ink-soft hover:bg-surface-2"
                }`}
              >
                <span className={`block whitespace-nowrap text-xs font-semibold ${organ === id ? "" : "text-ink"}`}>
                  {ORGAN_PROFILES.find((o) => o.id === id)?.name}
                </span>
                <span className="block whitespace-nowrap">{note}</span>
                {/* Subtle pointer line connecting the label toward the anatomical region */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1/2 hidden h-px w-8 -translate-y-1/2 bg-brand-600/45 sm:block ${
                    side === "left" ? "left-full" : "right-full"
                  }`}
                >
                  <span
                    className={`absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-brand-600 ${
                      side === "left" ? "right-0" : "left-0"
                    }`}
                  />
                </span>
              </button>
            ))}

          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
            <p aria-live="polite" className="text-center text-xs text-ink-soft">
              {failed.length > 0
                ? `Could not load: ${failed.join(", ")}.`
                : organ
                  ? `Showing ${organName} only`
                  : "Drag to turn. Click an organ to see it alone."}
            </p>
            <div
              role="toolbar"
              aria-label="3D view controls"
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-full bg-white p-1 shadow-soft"
            >
              <button
                type="button"
                aria-pressed={spin}
                onClick={() => setSpin((s) => !s)}
                className={`${spin ? on : off} inline-flex items-center gap-1.5`}
              >
                <RotateCw className="h-3.5 w-3.5" /> Rotate
              </button>
              <button type="button" aria-label="Zoom out" onClick={() => rig.current?.zoom(1.3)} className={off}>
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Zoom in" onClick={() => rig.current?.zoom(0.77)} className={off}>
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpin(false);
                  rig.current?.reset();
                }}
                className={`${off} inline-flex items-center gap-1.5`}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
              <button
                type="button"
                aria-pressed={quality === "hd"}
                title="HD needs a stronger graphics card"
                onClick={() => {
                  setFailed([]);
                  setQuality((q) => (q === "hd" ? "lite" : "hd"));
                }}
                className={quality === "hd" ? on : off}
              >
                HD
              </button>
            </div>
            <p className="text-[10px] text-ink-soft">Models: {MODEL_CREDIT}</p>
          </div>
        </>
      )}
      {full && <LoadingBadge />}
    </div>
  );
}
