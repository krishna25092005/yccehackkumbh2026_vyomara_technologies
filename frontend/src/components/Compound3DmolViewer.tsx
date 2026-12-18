import { useEffect, useRef, useState } from 'react';
import * as $3DmolNS from '3dmol';
import { Download, RotateCcw, RotateCw } from 'lucide-react';
import type { BackendCompoundRecord } from '@/lib/api';

const $3Dmol = (($3DmolNS as unknown as { default?: typeof $3DmolNS }).default ??
  $3DmolNS) as typeof $3DmolNS;

type MolStyle = 'ballstick' | 'stick' | 'sphere';

interface Compound3DmolViewerProps {
  compound: BackendCompoundRecord;
  heightClass?: string;
}

export function Compound3DmolViewer({
  compound,
  heightClass = 'h-[380px]',
}: Compound3DmolViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<$3DmolNS.GLViewer | null>(null);
  const [molStyle, setMolStyle] = useState<MolStyle>('ballstick');
  const [showSurface, setShowSurface] = useState(false);
  const [spinning, setSpinning] = useState(true);

  const sdf = compound.conformer_sdf ?? null;
  const has3d = Boolean(compound.conformer_available && sdf && sdf.trim().length > 0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !has3d || !sdf) return;
    el.innerHTML = '';

    const viewer = $3Dmol.createViewer(el, {
      backgroundColor: '#0f172a',
    });
    viewerRef.current = viewer;

    viewer.addModel(sdf, 'sdf');

    if (molStyle === 'stick') {
      viewer.setStyle({}, { stick: { radius: 0.18, colorscheme: 'Jmol' } });
    } else if (molStyle === 'sphere') {
      viewer.setStyle({}, { sphere: { scale: 0.45, colorscheme: 'Jmol' } });
    } else {
      viewer.setStyle(
        {},
        {
          stick: { radius: 0.14, colorscheme: 'Jmol' },
          sphere: { scale: 0.25, colorscheme: 'Jmol' },
        },
      );
    }

    if (showSurface && $3Dmol.SurfaceType) {
      try {
        viewer.addSurface($3Dmol.SurfaceType.VDW, {
          opacity: 0.28,
          color: '#93c5fd',
        });
      } catch {
        // Ignore if surface shader is unavailable in software WebGL
      }
    }

    viewer.zoomTo({});
    viewer.spin(spinning ? 'y' : false, 0.5);
    viewer.render();

    return () => {
      try {
        viewer.spin(false);
        viewer.clear();
      } catch {
        // noop
      }
      viewerRef.current = null;
      el.innerHTML = '';
    };
  }, [has3d, sdf, molStyle, showSurface, spinning]);

  // Keep the canvas matched to its box when the window or the column changes size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let frame = 0;
    const watcher = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const v = viewerRef.current;
        if (v) {
          v.resize();
          v.render();
        }
      });
    });
    watcher.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, [has3d]);

  function handleReset() {
    const v = viewerRef.current;
    if (!v) return;
    v.zoomTo({});
    v.render();
  }

  function downloadSdf() {
    if (!sdf) return;
    const blob = new Blob([sdf], { type: 'chemical/x-mdl-sdfile;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pubchem_cid_${compound.compound_id}_3d.sdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!has3d) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-[#0f172a] p-6 text-center text-white ${heightClass}`}
      >
        <span className="rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200">
          CID {compound.compound_id} · No Upstream 3D SDF
        </span>
        <p className="mt-3 max-w-sm text-sm font-semibold">{compound.name}</p>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-300">
          {compound.conformer_note ||
            'PubChem does not provide a precomputed 3D conformer SDF for this structure (common for large macrocycles). Chemical descriptors & SMILES are still loaded.'}
        </p>
        {compound.smiles && (
          <code className="mt-3 max-w-full overflow-x-auto rounded-xl bg-white/10 px-3 py-2 font-mono text-[11px] text-sky-200">
            {compound.smiles}
          </code>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative min-w-0 overflow-hidden rounded-3xl bg-[#0f172a] shadow-lift">
        <div
          ref={containerRef}
          className={heightClass}
          style={{ position: 'relative', width: '100%' }}
        />

        <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
            PubChem CID {compound.compound_id}
          </span>
          <span className="rounded-full bg-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
            3D Conformer (SDF)
          </span>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between text-[11px] text-slate-300/80">
          <span>Drag to rotate · Scroll to zoom</span>
          {compound.heavy_atoms != null && <span>{compound.heavy_atoms} heavy atoms</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ballstick', 'Ball & Stick'],
              ['stick', 'Stick'],
              ['sphere', 'Spacefill'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMolStyle(id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                molStyle === id
                  ? 'bg-ink-black text-white'
                  : 'bg-surface text-ink-soft hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowSurface((v) => !v)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              showSurface
                ? 'bg-brand-600 text-white'
                : 'bg-surface text-ink-soft hover:text-ink'
            }`}
          >
            VDW Surface
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpinning((s) => !s)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              spinning
                ? 'bg-ink-black text-white'
                : 'bg-surface text-ink-soft hover:text-ink'
            }`}
          >
            <RotateCw className="h-3 w-3" />
            {spinning ? 'Spin On' : 'Spin Off'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink-soft hover:text-ink"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={downloadSdf}
            className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
          >
            <Download className="h-3 w-3" />
            .SDF
          </button>
        </div>
      </div>
    </div>
  );
}
