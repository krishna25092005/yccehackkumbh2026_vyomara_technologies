import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Upload } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, Card, PageHeader, Textarea } from '@/components/ui';
import { AnalysisHistoryCard } from '@/components/BackendPanels';
import { Protein3DmolViewer } from '@/components/Protein3DmolViewer';
import {
  fetchBackend3DmolHeatmap,
  fetchBackendPdbText,
  type BackendThreeDmolHeatmap,
} from '@/lib/api';
import { useOpasStore } from '@/store/useOpasStore';

export default function SequenceLab() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const {
    pathogenMode,
    setPathogenMode,
    backendOnline,
    isAnalyzing,
    rawFasta,
    fastaError,
    mutations,
    selectedMutationId,
    setSelectedMutationId,
    analyzeFastaText,
    analyzeFastaFileUpload,
    runSampleStageTest,
    resetSampleFasta,
    lastJobId,
    stageTiming,
  } = useOpasStore();

  const [draft, setDraft] = useState(rawFasta);
  const [pdbText, setPdbText] = useState<string | null>(null);
  const [heatmap, setHeatmap] = useState<BackendThreeDmolHeatmap | null>(null);
  const selected = mutations.find((m) => m.id === selectedMutationId) ?? mutations[0];

  useEffect(() => {
    setDraft(rawFasta);
  }, [rawFasta]);

  useEffect(() => {
    if (!backendOnline) return;
    let active = true;
    void Promise.all([fetchBackendPdbText('6M0J'), fetchBackend3DmolHeatmap('6M0J')])
      .then(([pdb, map]) => {
        if (!active) return;
        setPdbText(pdb);
        setHeatmap(map);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [backendOnline]);
  const threatCount = mutations.filter((m) => m.tier === 'THREAT').length;
  const uncertainCount = mutations.filter((m) => m.tier === 'UNCERTAIN').length;
  const decoyCount = mutations.filter((m) => m.tier === 'DECOY').length;

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    void f.text().then((txt) => setDraft(txt));
    void analyzeFastaFileUpload(f);
  }

  return (
    <>
      <PageHeader
        title="Sequence & Blind Decoy Lab"
        subtitle="Upload or paste viral surface-protein or bacterial AMR FASTA sequences to separate viable escape threats from neutral decoys."
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={pathogenMode === 'viral' ? 'primary' : 'outline'}
              onClick={() => setPathogenMode('viral')}
            >
              Viral Escape (RBD / Spike)
            </Button>
            <Button
              size="sm"
              variant={pathogenMode === 'bacterial_amr' ? 'primary' : 'outline'}
              onClick={() => setPathogenMode('bacterial_amr')}
            >
              Bacterial AMR (NDARO)
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card
          title="Blind FASTA Input"
          className="lg:col-span-5"
          actions={
            <div className="flex gap-2">
              <input ref={fileRef} type="file" accept=".fasta,.fa,.fna,.faa,.txt" onChange={onFile} className="hidden" />
              <Button size="sm" variant="outline" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => fileRef.current?.click()}>
                Upload
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => {
                  resetSampleFasta();
                  setDraft(useOpasStore.getState().rawFasta);
                }}
              >
                Reset
              </Button>
            </div>
          }
        >
          <Textarea
            rows={11}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="font-mono text-xs"
            aria-label="FASTA input"
          />
          {fastaError && (
            <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
              {fastaError}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-700">{threatCount} Threats</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">{uncertainCount} Uncertain</span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-700">{decoyCount} Decoys</span>
              {stageTiming && (
                <span
                  className={cn(
                    'rounded-full px-2.5 py-1 font-semibold',
                    stageTiming.withinGate ? 'bg-brand-50 text-brand-700' : 'bg-amber-100 text-amber-800',
                  )}
                  title={`${stageTiming.recordsPerSecond.toFixed(1)} sequences per second, measured on this machine`}
                >
                  {stageTiming.records} seqs in {(stageTiming.processingMs / 1000).toFixed(1)}s
                  {stageTiming.withinGate ? ` (under ${stageTiming.gateSeconds}s gate)` : ` (over ${stageTiming.gateSeconds}s gate)`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" loading={isAnalyzing} onClick={() => void runSampleStageTest()}>
                Stage Blind Sample
              </Button>
              <Button size="sm" loading={isAnalyzing} onClick={() => void analyzeFastaText(draft)}>
                Run Decoy Separation
              </Button>
            </div>
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-7">
          <Card title="Ranked Mutations & Classification">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Mutation</th>
                    <th className="hidden sm:table-cell">Sequence ID</th>
                    <th>Escape</th>
                    <th>Viability</th>
                    <th>Uncertainty</th>
                    <th>Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mutations.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedMutationId(m.id)}
                      className={`cursor-pointer transition ${
                        selected?.id === m.id ? 'bg-brand-50/70' : 'hover:bg-surface'
                      }`}
                    >
                      <td className="py-2.5 font-mono text-xs font-semibold text-ink">{m.mutationCode}</td>
                      <td className="hidden text-xs text-ink-soft sm:table-cell">{m.sequenceId}</td>
                      <td className="font-medium">{Math.round(m.escapeProbability * 100)}%</td>
                      <td>{Math.round(m.viabilityScore * 100)}%</td>
                      <td className="text-xs text-ink-soft">±{Math.round(m.uncertainty * 100)}%</td>
                      <td>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            m.tier === 'THREAT'
                              ? 'bg-red-100 text-red-700'
                              : m.tier === 'UNCERTAIN'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {m.tier}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {selected && (
            <Card title={`Explainability & 3D Protein Context: ${selected.mutationCode}`}>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <div className="space-y-3">
                  <p className="text-xs text-ink-soft">{selected.provenance}</p>
                  {[
                    ['ESM-2 Fitness / Viability', selected.rationale.fitnessComponent],
                    ['Surface Accessibility (WCN)', selected.rationale.accessibilityComponent],
                    ['Physicochemical Dissimilarity', selected.rationale.dissimilarityComponent],
                    ['Receptor Interface Proximity', selected.rationale.interfaceProximity],
                  ].map(([lbl, val]) => (
                    <div key={String(lbl)}>
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-ink">{lbl}</span>
                        <span className="text-ink-soft">{Math.round(Number(val) * 100)}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${Number(val) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                {pdbText && heatmap && !selected.sequenceId.toUpperCase().includes('BAC') ? (
                  <Protein3DmolViewer
                    pdbText={pdbText}
                    heatmap={heatmap}
                    colorMode="escape"
                    highlightSite={selected.position > 0 ? selected.position : null}
                    highlightLabel={selected.mutationCode}
                    heightClass="h-[240px]"
                  />
                ) : (
                  <div className="flex h-[240px] flex-col items-center justify-center rounded-2xl border border-black/[0.06] bg-surface-2 p-4 text-center">
                    <p className="text-xs font-semibold text-ink">
                      {selected.sequenceId.toUpperCase().includes('BAC')
                        ? 'Bacterial AMR Locus Selected'
                        : '3D Protein Context'}
                    </p>
                    <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-ink-soft">
                      {selected.sequenceId.toUpperCase().includes('BAC')
                        ? '6M0J represents SARS-CoV-2 Spike RBD. Inspect antibiotic small-molecule 3D conformers on PubChem in References.'
                        : 'Connect to the backend API to render the interactive 6M0J 3Dmol escape heatmap.'}
                    </p>
                    <Link
                      to="/app/references"
                      className="mt-3 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Open References &amp; 3D Structures
                    </Link>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      <div className="mt-5">
        <AnalysisHistoryCard backendOnline={backendOnline} refreshKey={lastJobId} />
      </div>
    </>
  );
}
