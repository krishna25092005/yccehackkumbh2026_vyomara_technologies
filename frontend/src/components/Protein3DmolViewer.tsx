import { useEffect, useRef, useState } from 'react';
import * as $3DmolNS from '3dmol';
import { RotateCcw, RotateCw } from 'lucide-react';
import type { BackendThreeDmolHeatmap } from '@/lib/api';

const $3Dmol = (($3DmolNS as unknown as { default?: typeof $3DmolNS }).default ??
  $3DmolNS) as typeof $3DmolNS;

interface Protein3DmolViewerProps {
  pdbText: string;
  heatmap: BackendThreeDmolHeatmap;
  colorMode: 'escape' | 'vulnerability';
  highlightSite?: number | null;
  highlightLabel?: string | null;
  dockedLigandSdf?: string | null;
  heightClass?: string;
}

export function Protein3DmolViewer({
  pdbText,
  heatmap,
  colorMode,
  highlightSite,
  highlightLabel,
  dockedLigandSdf,
  heightClass = 'h-[400px]',
}: Protein3DmolViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<$3DmolNS.GLViewer | null>(null);
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !pdbText) return;
    el.innerHTML = '';

    const viewer = $3Dmol.createViewer(el, {
      backgroundColor: '#0f1d38',
    });
    viewerRef.current = viewer;

    viewer.addModel(pdbText, 'pdb');
    viewer.setStyle({}, { cartoon: { color: '#3b4f78', opacity: 0.45 } });

    const targetChain = heatmap.target_chain;
    for (const res of heatmap.residues) {
      const col = colorMode === 'escape' ? res.color_escape : res.color_vulnerability;
      const isSelected = highlightSite != null && res.site === highlightSite;
      const markStick = res.is_user_mutated || isSelected;
      viewer.setStyle(
        { chain: targetChain, resi: res.site },
        {
          cartoon: { color: isSelected ? '#ff1744' : col, opacity: 1.0 },
          ...(markStick ? { stick: { color: '#ff1744', radius: 0.25 } } : {}),
        },
      );
      if (isSelected && highlightLabel) {
        viewer.addLabel(highlightLabel, {
          position: { chain: targetChain, resi: res.site },
          backgroundColor: '#dc2626',
          fontColor: '#ffffff',
          fontSize: 11,
          backgroundOpacity: 0.9,
        });
      } else if (res.is_user_mutated && res.user_mutation) {
        viewer.addLabel(res.user_mutation, {
          position: { chain: targetChain, resi: res.site },
          backgroundColor: '#ff1744',
          fontColor: '#ffffff',
          fontSize: 10,
          backgroundOpacity: 0.85,
        });
      }
    }

    if (dockedLigandSdf) {
      viewer.addModel(dockedLigandSdf, 'sdf');
      viewer.setStyle({ model: -1 }, { stick: { colorscheme: 'cyanCarbon', radius: 0.26 } });
    }

    viewer.zoomTo({ chain: targetChain });
    viewer.spin(spinning ? 'y' : false, 0.35);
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
  }, [pdbText, heatmap, colorMode, highlightSite, highlightLabel, dockedLigandSdf, spinning]);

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
  }, []);

  function handleReset() {
    const v = viewerRef.current;
    if (!v) return;
    v.zoomTo({ chain: heatmap.target_chain });
    v.render();
  }

  return (
    <div className="relative min-w-0 overflow-hidden rounded-3xl bg-[#0f1d38] shadow-lift">
      <div
        ref={containerRef}
        className={heightClass}
        style={{ position: 'relative', width: '100%' }}
      />
      <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
        <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
          PDB {heatmap.pdb_id} · Chain {heatmap.target_chain} ({heatmap.residue_count} residues)
        </span>
        {dockedLigandSdf && (
          <span className="rounded-full bg-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
            DiffDock Ligand Pose Overlaid
          </span>
        )}
      </div>
      <div className="absolute bottom-3 right-3.5 flex gap-1.5">
        <button
          type="button"
          onClick={() => setSpinning((s) => !s)}
          className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md hover:bg-white/25"
        >
          <RotateCw className="h-3 w-3" />
          {spinning ? 'Pause' : 'Spin'}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md hover:bg-white/25"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>
    </div>
  );
}
