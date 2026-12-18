/**
 * The 3D twin's view settings, kept across reloads.
 *
 * Only what the researcher deliberately sets on the panel is stored: which
 * anatomical layers show and how strongly, whether the body outline is drawn
 * behind an isolated organ, the HD toggle, and whether the body turns. The
 * analysis itself is never persisted here, so a reload never restores a
 * stale result as though it had just been computed.
 *
 * Layers are stored as id/visible/opacity only. Labels, systems and
 * compartments always come from the code, so renaming a layer does not leave
 * an old name stuck in someone's browser.
 */

import { INITIAL_ANATOMICAL_LAYERS, type AnatomyPreset } from '@/lib/referenceData';
import type { AnatomicalLayerState } from '@/types/opas';

const KEY = 'opas.twin.view.v1';

const PRESETS: readonly AnatomyPreset[] = [
  'clinical_focus',
  'skin_surface',
  'full_peel',
  'neuro_respiratory',
] as const;

export type Quality = 'hd' | 'lite';

type StoredLayer = { id: string; visible: boolean; opacity: number };

export type TwinViewSettings = {
  layers: StoredLayer[];
  anatomyPreset: AnatomyPreset;
  organInBody: boolean;
  quality: Quality;
  animate: boolean;
};

function isStoredLayer(v: unknown): v is StoredLayer {
  if (typeof v !== 'object' || v === null) return false;
  const l = v as Record<string, unknown>;
  return (
    typeof l.id === 'string' &&
    typeof l.visible === 'boolean' &&
    typeof l.opacity === 'number' &&
    Number.isFinite(l.opacity)
  );
}

/** Whatever was stored, with anything malformed dropped rather than trusted. */
export function readTwinSettings(): Partial<TwinViewSettings> {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const p = parsed as Record<string, unknown>;
    const out: Partial<TwinViewSettings> = {};

    if (Array.isArray(p.layers)) {
      const layers = p.layers.filter(isStoredLayer);
      if (layers.length) out.layers = layers;
    }
    if (PRESETS.includes(p.anatomyPreset as AnatomyPreset)) {
      out.anatomyPreset = p.anatomyPreset as AnatomyPreset;
    }
    if (typeof p.organInBody === 'boolean') out.organInBody = p.organInBody;
    if (p.quality === 'hd' || p.quality === 'lite') out.quality = p.quality;
    if (typeof p.animate === 'boolean') out.animate = p.animate;

    return out;
  } catch {
    // Unreadable or blocked storage: fall back to the defaults.
    return {};
  }
}

/** Merge a change into what is stored. */
export function writeTwinSettings(patch: Partial<TwinViewSettings>): void {
  try {
    const next = { ...readTwinSettings(), ...patch };
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Ignore quota and privacy-mode errors; the setting simply will not stick.
  }
}

/** Default layers with any saved visibility and opacity applied on top. */
export function hydratedLayers(): AnatomicalLayerState[] {
  const saved = readTwinSettings().layers;
  if (!saved) return INITIAL_ANATOMICAL_LAYERS;
  const byId = new Map(saved.map((l) => [l.id, l]));
  return INITIAL_ANATOMICAL_LAYERS.map((layer) => {
    const hit = byId.get(layer.id);
    if (!hit) return layer;
    return {
      ...layer,
      visible: hit.visible,
      opacity: Math.min(100, Math.max(0, Math.round(hit.opacity))),
    };
  });
}

/** Reduce the store's layers to the fields worth keeping. */
export function layersForStorage(layers: AnatomicalLayerState[]): StoredLayer[] {
  return layers.map((l) => ({ id: l.id, visible: l.visible, opacity: l.opacity }));
}
