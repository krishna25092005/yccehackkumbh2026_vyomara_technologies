import { useEffect, useRef } from 'react';
import * as $3DmolNS from '3dmol';
import type { ThreeDmolHeatmapResponse } from '@/lib/types';

const $3Dmol = (($3DmolNS as unknown as { default?: typeof $3DmolNS }).default ?? $3DmolNS) as typeof $3DmolNS;

interface Props {
  pdbText: string;
  heatmap: ThreeDmolHeatmapResponse;
  colorMode: 'escape' | 'vulnerability';
  dockedLigandSdf?: string | null;
  heightClass?: string;
}

export function Protein3DmolViewer({
  pdbText,
  heatmap,
  colorMode,
  dockedLigandSdf,
  heightClass = 'h-[440px]',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !pdbText) return;
    el.innerHTML = '';

    const viewer = $3Dmol.createViewer(el, {
      backgroundColor: '#0f1d38',
    });

    viewer.addModel(pdbText, 'pdb');
    viewer.setStyle({}, { cartoon: { color: '#3b4f78', opacity: 0.45 } });

    const targetChain = heatmap.target_chain;
    for (const res of heatmap.residues) {
      const col = colorMode === 'escape' ? res.color_escape : res.color_vulnerability;
      viewer.setStyle(
        { chain: targetChain, resi: res.site },
        {
          cartoon: { color: col, opacity: 1.0 },
          ...(res.is_user_mutated ? { stick: { color: '#ff1744', radius: 0.24 } } : {}),
        },
      );
      if (res.is_user_mutated && res.user_mutation) {
        viewer.addLabel(res.user_mutation, {
          position: { chain: targetChain, resi: res.site },
          backgroundColor: '#ff1744',
          fontColor: '#ffffff',
          fontSize: 11,
          backgroundOpacity: 0.85,
        });
      }
    }

    if (dockedLigandSdf) {
      viewer.addModel(dockedLigandSdf, 'sdf');
      viewer.setStyle({ model: -1 }, { stick: { colorscheme: 'cyanCarbon', radius: 0.25 } });
    }

    viewer.zoomTo({ chain: targetChain });
    viewer.render();

    return () => {
      el.innerHTML = '';
    };
  }, [pdbText, heatmap, colorMode, dockedLigandSdf]);

  return (
    <div className="relative overflow-hidden rounded-3xl bg-[#0f1d38] shadow-lift">
      <div ref={containerRef} className={heightClass} style={{ position: 'relative', width: '100%' }} />
      <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap gap-2">
        <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
          PDB {heatmap.pdb_id} · Chain {heatmap.target_chain} ({heatmap.residue_count} residues)
        </span>
        {dockedLigandSdf && (
          <span className="rounded-full bg-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
            DiffDock Ligand Pose Overlaid
          </span>
        )}
      </div>
    </div>
  );
}
