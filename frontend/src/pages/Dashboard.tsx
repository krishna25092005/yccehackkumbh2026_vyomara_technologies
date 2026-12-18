import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Box,
  Brain,
  CalendarDays,
  Check,
  ClipboardCheck,
  Dna,
  Gauge,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AccessibleChart } from '@/components/AccessibleChart';
import { describeBarChart, describeLineChart } from '@/lib/chartSummary';
import { Button, Card, PageHeader, Select } from '@/components/ui';
import { HumanTwin } from '@/components/three/HumanTwin';
import { LayerPanel } from '@/components/three/LayerPanel';
import { Protein3DmolViewer } from '@/components/Protein3DmolViewer';
import {
  fetchBackend3DmolHeatmap,
  fetchBackendPdbText,
  type BackendThreeDmolHeatmap,
} from '@/lib/api';
import { cn } from '@/lib/cn';
import { computeSequenceStats, useDashboardBackend } from '@/lib/dashboardData';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { ORGAN_PROFILES, type AnatomyPreset } from '@/lib/referenceData';
import { useOpasStore } from '@/store/useOpasStore';
import type { OrganId } from '@/types/opas';

const VIEWS: { preset: AnatomyPreset; label: string }[] = [
  { preset: 'clinical_focus', label: 'Overview' },
  { preset: 'skin_surface', label: 'Skin' },
  { preset: 'full_peel', label: 'Anatomy' },
  { preset: 'neuro_respiratory', label: 'Neuro & airway' },
];

const ORGAN_COLORS: Record<OrganId, string> = {
  nasal: '#0b0b0c',
  lung: '#345bd6',
  gut: '#059669',
  cns: '#dc2626',
  liver: '#d97706',
};

/** The five compartments, in the order a screen reader should hear them. */
const ORGAN_LINES = [
  { key: 'nasal', label: 'Nasal' },
  { key: 'lung', label: 'Lung' },
  { key: 'gut', label: 'Gut' },
  { key: 'cns', label: 'CNS' },
  { key: 'liver', label: 'Liver' },
];

const TIER_DOT = { THREAT: 'bg-red-500', UNCERTAIN: 'bg-amber-500', DECOY: 'bg-emerald-500' } as const;
const TIER_PILL = {
  THREAT: 'bg-red-50 text-red-700',
  UNCERTAIN: 'bg-amber-50 text-amber-800',
  DECOY: 'bg-emerald-50 text-emerald-700',
} as const;

/** Panel title with its icon, in the style of the reference dashboard. */
function PanelTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 text-base font-semibold">
      <Icon className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
      {children}
    </span>
  );
}

function ViewDetails({ to, children = 'View details' }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className="tap-link inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
      {children} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}

/** Level of a 0..1 amount, with the colour it is shown in. */
function level(x: number, low: number, high: number): { text: string; dot: string; tone: string } {
  if (x < low) return { text: 'Low', dot: 'bg-emerald-500', tone: 'text-emerald-600' };
  if (x < high) return { text: 'Moderate', dot: 'bg-amber-500', tone: 'text-amber-600' };
  return { text: 'High', dot: 'bg-red-500', tone: 'text-red-600' };
}

/** A simple double helix, drawn in the brand blue. */
function HelixGlyph() {
  const rows = Array.from({ length: 46 }, (_, i) => i * 3.2);
  const x1 = (y: number) => 36 + 20 * Math.sin(y / 11);
  const x2 = (y: number) => 36 - 20 * Math.sin(y / 11);
  const line = (f: (y: number) => number) => rows.map((y, i) => `${i ? 'L' : 'M'}${f(y).toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 72 150" className="h-full w-full" aria-hidden>
      {rows
        .filter((_, i) => i % 3 === 1)
        .map((y) => (
          <line
            key={y}
            x1={x1(y)}
            y1={y}
            x2={x2(y)}
            y2={y}
            stroke="#90a8ef"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity={0.45 + 0.4 * Math.abs(Math.cos(y / 11))}
          />
        ))}
      <path d={line(x1)} fill="none" stroke="#345bd6" strokeWidth="3.2" strokeLinecap="round" />
      <path d={line(x2)} fill="none" stroke="#5f80e4" strokeWidth="3.2" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

const RECEPTOR_COLORS = ['#345bd6', '#0b0b0c', '#60a5fa', '#059669', '#b45309', '#7c3aed'];

export default function Dashboard() {
  const [query, setQuery] = useState('');
  const [searchMiss, setSearchMiss] = useState(false);
  const {
    cutoffDate,
    mutations,
    selectedMutationId,
    setSelectedMutationId,
    anatomyPreset,
    applyAnatomyPreset,
    pathogenMode,
    setPathogenMode,
    syncBackendOde,
    rawFasta,
    selectedOrgan,
    setSelectedOrgan,
    isolateOrgan,
    affinityMult,
    neutralization,
    abTiter,
    spilloverMult,
    backendOde,
    backendOnline,
    backendLabel,
    setOdeParam,
  } = useOpasStore();

  const selectedMutation = mutations.find((m) => m.id === selectedMutationId) ?? mutations[0];
  const threatCount = mutations.filter((m) => m.tier === 'THREAT').length;
  const decoyCount = mutations.filter((m) => m.tier === 'DECOY').length;
  const activeOrgan = ORGAN_PROFILES.find((o) => o.id === selectedOrgan) ?? ORGAN_PROFILES[1];

  const localOde = useMemo(
    () =>
      solveCoupledOrganOde({
        affinityMult,
        neutralization,
        abTiter,
        spilloverMult,
        escapeFactor: selectedMutation ? selectedMutation.escapeProbability * 0.85 : 0.4,
        viabilityFactor: selectedMutation ? selectedMutation.viabilityScore : 0.85,
      }),
    [affinityMult, neutralization, abTiter, spilloverMult, selectedMutation],
  );
  const odeResult = backendOde ?? localOde;
  const peaks = odeResult.summary.peaks;
  const maxPeak = Math.max(...Object.values(peaks), 1e-6);

  const backend = useDashboardBackend(backendOnline, pathogenMode, affinityMult);
  const seq = useMemo(() => computeSequenceStats(rawFasta, selectedMutation?.sequenceId), [rawFasta, selectedMutation]);

  const [pdbText, setPdbText] = useState<string | null>(null);
  const [heatmap, setHeatmap] = useState<BackendThreeDmolHeatmap | null>(null);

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

  const topVariants = useMemo(() => [...mutations].sort((a, b) => b.compositeRisk - a.compositeRisk).slice(0, 3), [mutations]);

  // Receptor expression is measured by the backend from HPA and GTEx; there
  // is no bundled stand-in, so offline this chart is simply empty.
  const receptorData = ORGAN_PROFILES.flatMap((o) => {
    const live = backend.tropism[o.id];
    if (!live) return [];
    const row: Record<string, string | number> = { organ: o.name.split(' ')[0] };
    for (const r of live.receptors) row[r.gene] = Math.round(r.value * 100);
    return [row];
  });

  // However many receptors the backend reports for this pathogen profile.
  const receptorGenes = [
    ...new Set(receptorData.flatMap((r) => Object.keys(r).filter((k) => k !== 'organ'))),
  ].sort();

  // Spoken stand-ins for the two charts below, for anyone who cannot see them.
  const odeDescription = useMemo(
    () =>
      describeLineChart(odeResult.series as unknown as Array<Record<string, number>>, ORGAN_LINES, {
        xKey: 'hour',
        xLabel: 'Hour',
        xUnit: 'h',
        caption: 'Pathogen load per organ over the simulated run',
        lead: 'Line chart of pathogen load in the nasal cavity, lung, gut, CNS and liver.',
      }),
    [odeResult.series],
  );
  const receptorDescription = describeBarChart(
    receptorData,
    'organ',
    receptorGenes.map((gene) => ({ key: gene, label: gene })),
    {
      caption: 'Host-receptor expression per organ, normalized to 100',
      categoryLabel: 'Organ',
      lead: 'Grouped bar chart of host-receptor expression per organ, from the Human Protein Atlas and GTEx, normalized to 100.',
      digits: 0,
    },
  );

  // CNS card: three plain-language readings from real numbers.
  // Share of the five-organ total, as the backend defines it; offline it comes from the built-in baselines.
  const cnsShare = backend.tropism.cns?.share ?? null;
  const cnsDominant = backend.tropism.cns?.receptors[0];
  const cnsStatus = [
    {
      label: 'Entry share',
      value: cnsShare === null ? '-' : `${cnsShare.toFixed(1)}%`,
      ...level((cnsShare ?? 0) / 100, 0.15, 0.3),
    },
    {
      label: cnsDominant ? `${cnsDominant.gene} receptor` : 'Dominant receptor',
      value: cnsDominant ? `${Math.round(cnsDominant.value * 100)}%` : '-',
      ...level(cnsDominant ? cnsDominant.value : 0, 0.35, 0.65),
    },
    { label: 'Peak load', value: peaks.cns.toFixed(2), ...level(peaks.cns / maxPeak, 0.25, 0.6) },
  ];

  const kpis: { icon: LucideIcon; value: string; unit: string; label: string }[] = [
    { icon: Activity, value: peaks[selectedOrgan].toFixed(2), unit: 'load', label: 'Peak' },
    {
      icon: ShieldAlert,
      value: selectedMutation ? `${Math.round(selectedMutation.escapeProbability * 100)}` : '-',
      unit: '%',
      label: 'Escape',
    },
    {
      icon: Dna,
      value: selectedMutation ? `${Math.round(selectedMutation.viabilityScore * 100)}` : '-',
      unit: '%',
      label: 'Viability',
    },
    { icon: Gauge, value: affinityMult.toFixed(2), unit: 'x', label: 'Affinity' },
  ];

  // Pipeline audit: every line is a real check.
  const aurocGain = backend.auroc !== null && backend.randomAuroc !== null ? backend.auroc - backend.randomAuroc : null;
  const checks: { label: string; ok: boolean; detail: string }[] = [
    { label: 'Backend API', ok: backendOnline, detail: backendOnline ? backendLabel : 'Using the local engine' },
    {
      label: 'Zero-leakage audit',
      ok: backend.leakage?.passed === true,
      detail: backend.leakage ? backend.leakage.detail : 'Needs the backend',
    },
    {
      label: 'Holdout AUROC',
      ok: aurocGain !== null && aurocGain > 0.1,
      detail:
        backend.auroc !== null ? `${backend.auroc.toFixed(2)} vs ${(backend.randomAuroc ?? 0.5).toFixed(2)} random` : 'Needs the backend',
    },
    { label: 'Model artifacts', ok: backend.artifactsReady === true, detail: backend.artifactsReady ? 'All loaded' : 'Not confirmed' },
    { label: 'Decoy gate', ok: mutations.length > 0, detail: `${threatCount} threats, ${decoyCount} neutral decoys` },
  ];
  const passed = checks.filter((c) => c.ok).length;
  const allDone = passed === checks.length;

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;
    const organ = ORGAN_PROFILES.find((o) => o.name.toLowerCase().includes(q) || o.id.includes(q));
    const mutation = mutations.find((m) => m.mutationCode.toLowerCase().includes(q));
    if (organ) isolateOrgan(organ.id);
    else if (mutation) setSelectedMutationId(mutation.id);
    setSearchMiss(!organ && !mutation);
  }

  return (
    <>
      <PageHeader
        title="OPaS Surveillance Overview"
        subtitle={`Organism Pathogen Simulation · Temporal Cutoff ${cutoffDate} · Zero Post-Cutoff Leakage`}
        actions={
          <>
            <form onSubmit={handleSearch} role="search" className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input
                type="search"
                list="dashboard-search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchMiss(false);
                }}
                placeholder="Find an organ or mutation"
                aria-label="Find an organ or mutation"
                className="h-[42px] w-full rounded-full bg-white pl-10 sm:w-56 pr-4 text-sm text-ink shadow-soft placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <datalist id="dashboard-search">
                {ORGAN_PROFILES.map((o) => (
                  <option key={o.id} value={o.name} />
                ))}
                {mutations.map((m) => (
                  <option key={m.id} value={m.mutationCode} />
                ))}
              </datalist>
            </form>
            <Select
              aria-label="Pathogen"
              value={pathogenMode}
              onChange={(e) => {
                setPathogenMode(e.target.value as typeof pathogenMode);
                void syncBackendOde();
              }}
              className="!h-[42px] !w-full !rounded-full !bg-white !py-0 shadow-soft sm:!w-auto"
            >
              <option value="viral">Viral · SARS-CoV-2 Spike</option>
              <option value="bacterial_amr">Bacterial · AMR (NDARO)</option>
            </Select>
            <Link to="/app/evaluation">
              <Button variant="outline" size="sm">
                Export EVAL_REPORT.md
              </Button>
            </Link>
          </>
        }
      />

      {searchMiss && (
        <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          No organ or mutation matches &ldquo;{query}&rdquo;.
        </p>
      )}

      {/* View tabs + data cutoff, like the reference's tab row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Body view" className="no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-soft">
          {VIEWS.map(({ preset, label }) => (
            <button
              key={preset}
              type="button"
              aria-pressed={anatomyPreset === preset}
              onClick={() => applyAnatomyPreset(preset)}
              className={cn(
                'whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition sm:px-5',
                anatomyPreset === preset
                  ? 'bg-brand-600 text-white shadow-[0_8px_20px_-8px_rgba(52,91,214,0.6)]'
                  : 'text-ink-soft hover:bg-surface hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-medium text-ink shadow-soft">
          <CalendarDays className="h-4 w-4 text-ink-soft" aria-hidden />
          Data cutoff {cutoffDate}
        </span>
      </div>

      {/* Three columns: pathogen readings | human twin | host readings */}
      <div className="grid gap-4 lg:grid-cols-2 min-[1380px]:grid-cols-[minmax(0,1fr)_minmax(0,1.75fr)_minmax(0,1fr)]">
        {/* LEFT */}
        <div className="flex flex-col gap-4">
          <Card title={<PanelTitle icon={Activity}>Live Pathogen Kinetics</PanelTitle>}>
            <p className="mb-3 text-xs text-ink-soft">
              {activeOrgan.name} · {selectedMutation ? selectedMutation.mutationCode : 'no variant selected'}
            </p>
            <dl className="grid grid-cols-4 gap-2">
              {kpis.map((k) => (
                <div key={k.label} className="flex min-w-0 flex-col items-center rounded-2xl bg-surface-2 px-1 py-3 text-center">
                  <k.icon className="mb-1.5 h-5 w-5 text-brand-600" aria-hidden />
                  <dd className="text-xl font-semibold leading-none tracking-tight text-ink">{k.value}</dd>
                  <span className="mt-1 text-[11px] leading-none text-ink-soft">{k.unit}</span>
                  <dt className="mt-0.5 text-[11px] text-ink-soft">{k.label}</dt>
                </div>
              ))}
            </dl>
            <AccessibleChart summary={odeDescription.summary} className="mt-3 h-[112px]">
              <ResponsiveContainer>
                <LineChart data={odeResult.series} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="hour" hide />
                  <YAxis hide domain={[0, 'auto']} />
                  <Tooltip labelFormatter={(h) => `${h} h`} contentStyle={{ borderRadius: 12, fontSize: 11, border: '1px solid rgba(0,0,0,0.08)' }} />
                  {(Object.keys(ORGAN_COLORS) as OrganId[]).map((id) => (
                    <Line
                      key={id}
                      type="monotone"
                      dataKey={id}
                      stroke={ORGAN_COLORS[id]}
                      strokeWidth={id === selectedOrgan ? 2.6 : 1.3}
                      strokeOpacity={id === selectedOrgan ? 1 : 0.45}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </AccessibleChart>
          </Card>

          <Card title={<PanelTitle icon={ShieldAlert}>Variant Escape Map</PanelTitle>} actions={<ViewDetails to="/app/sequence-lab">Sequence Lab</ViewDetails>}>
            {topVariants.length === 0 ? (
              <p className="rounded-2xl bg-surface-2 px-4 py-6 text-center text-xs text-ink-soft">Upload a blind FASTA to rank variants.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {topVariants.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m.id === selectedMutationId}
                    onClick={() => setSelectedMutationId(m.id)}
                    className={cn(
                      'flex aspect-[4/5] min-w-0 flex-col justify-between rounded-2xl border border-black/[0.06] bg-surface-2 p-3 text-left text-ink transition hover:bg-surface',
                      m.id === selectedMutationId && 'border-brand-500/40 bg-brand-50/70 ring-2 ring-brand-500/30',
                    )}
                  >
                    <span className={cn('inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', TIER_PILL[m.tier])}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', TIER_DOT[m.tier])} />
                      {m.tier}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 block break-words text-[13px] font-semibold leading-tight text-ink">{m.mutationCode}</span>
                      <span className="mt-1.5 block text-2xl font-semibold leading-none text-brand-600">
                        {Math.round(m.escapeProbability * 100)}
                        <span className="text-xs text-ink-soft">%</span>
                      </span>
                      <span className="text-[11px] text-ink-soft">escape</span>
                    </span>
                    <span className="h-1.5 rounded-full bg-brand-100" title={`Viability ${Math.round(m.viabilityScore * 100)}%`}>
                      <span className="block h-full rounded-full bg-brand-600" style={{ width: `${m.viabilityScore * 100}%` }} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card className="flex-1" title={<PanelTitle icon={Target}>Conserved Targets</PanelTitle>} actions={<ViewDetails to="/app/evaluation" />}>
            <div className="flex gap-3">
              <div className="flex w-[34%] shrink-0 flex-col justify-between rounded-2xl border border-black/[0.06] bg-surface-2 p-3 text-ink">
                <span className="text-[11px] font-medium text-ink-soft">Durable sites</span>
                <span className="text-4xl font-semibold leading-none text-brand-600">{backend.targets.length}</span>
                <span className="text-[11px] leading-snug text-ink-soft">{backend.targetsLive ? 'Live from backend' : 'Needs backend'}</span>
              </div>
              <ul className="min-w-0 flex-1 space-y-2">
                {backend.targets.slice(0, 3).map((t) => (
                  <li key={`${t.label}-${t.range}`} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                      <Check className="h-3 w-3" aria-hidden />
                    </span>
                    <span className="min-w-0 text-[11px] leading-snug">
                      <span className="line-clamp-2 block break-words text-xs font-semibold text-ink" title={t.note}>
                        {t.label}
                      </span>
                      <span className="text-ink-soft">
                        {t.range} · {(t.conservation * 100).toFixed(1)}% conserved
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>

        {/* CENTRE: the human twin */}
        <section
          aria-labelledby="twin-title"
          className="order-first flex min-w-0 flex-col rounded-3xl border border-black/[0.05] bg-white p-4 shadow-soft sm:p-5 lg:col-span-2 min-[1380px]:order-none min-[1380px]:col-span-1"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="twin-title">
              <PanelTitle icon={Box}>Human Digital Twin</PanelTitle>
            </h2>
            <ViewDetails to="/app/organ-explorer">Organ Explorer</ViewDetails>
          </div>
          <HumanTwin
            label="3D human digital twin"
            callouts
            className="h-[600px] sm:h-[540px] min-[1380px]:h-auto min-[1380px]:min-h-[560px] min-[1380px]:flex-1"
          />
          <div className="mt-4 rounded-2xl bg-surface-2 p-3">
            <LayerPanel columns={2} />
          </div>
        </section>

        {/* RIGHT */}
        <div className="flex flex-col gap-4">
          <Card title={<PanelTitle icon={Brain}>CNS Neuro-invasion</PanelTitle>} actions={<ViewDetails to="/app/organ-explorer" />}>
            <div className="grid grid-cols-[1.1fr_1fr] items-center gap-2">
              <HumanTwin label="Brain, 3D" mode="organ" organ="cns" className="h-[190px] !rounded-2xl !bg-none" />
              <ul className="space-y-3">
                {cnsStatus.map((s) => (
                  <li key={s.label} className="flex items-start gap-2 text-[11px] leading-tight">
                    <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', s.dot)} />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{s.label}</span>
                      <span className="block text-ink-soft">{s.value}</span>
                      <span className={cn('block font-medium', s.tone)}>{s.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">
              Nasal route to the olfactory bulb, then the brain. {pathogenMode === 'bacterial_amr' ? 'Bacterial' : 'Viral'} profile.
            </p>
          </Card>

          <Card title={<PanelTitle icon={Dna}>Genomic Sequence</PanelTitle>} actions={<ViewDetails to="/app/sequence-lab" />}>
            {seq ? (
              <>
                {pdbText && heatmap ? (
                  <div className="space-y-3">
                    <Protein3DmolViewer
                      pdbText={pdbText}
                      heatmap={heatmap}
                      colorMode="escape"
                      highlightSite={selectedMutation && selectedMutation.position > 0 ? selectedMutation.position : null}
                      highlightLabel={selectedMutation?.mutationCode}
                      heightClass="h-[175px]"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{seq.kind === 'nucleotide' ? 'Nucleotide map' : 'Residue map'}</p>
                      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                        {seq.bars.map((b) => (
                          <li key={b.label} className="grid grid-cols-[1rem_1fr_2.6rem] items-center gap-2 text-[11px]">
                            <span className="font-semibold text-ink">{b.label}</span>
                            <span className="h-1.5 overflow-hidden rounded-full bg-brand-100">
                              <span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, b.pct * 3)}%` }} />
                            </span>
                            <span className="text-right text-ink-soft">{b.pct}%</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[72px_1fr] gap-4">
                    <div className="h-[130px]">
                      <HelixGlyph />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{seq.kind === 'nucleotide' ? 'Nucleotide map' : 'Residue map'}</p>
                      <ul className="mt-2 space-y-2">
                        {seq.bars.map((b) => (
                          <li key={b.label} className="grid grid-cols-[1rem_1fr_2.6rem] items-center gap-2 text-[11px]">
                            <span className="font-semibold text-ink">{b.label}</span>
                            <span className="h-1.5 overflow-hidden rounded-full bg-brand-100">
                              <span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, b.pct * 3)}%` }} />
                            </span>
                            <span className="text-right text-ink-soft">{b.pct}%</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <p className="mt-3 text-xs font-semibold text-ink">First residues</p>
                <p className="mt-1 flex flex-wrap gap-x-2 font-mono text-sm tracking-wide text-ink-soft" aria-label={seq.strip.join(' ')}>
                  {seq.strip.map((c, i) => (
                    <span key={i}>{c}</span>
                  ))}
                </p>
                <p className="mt-2 truncate text-[11px] text-ink-soft" title={seq.recordId}>
                  {seq.recordId} · {seq.length} {seq.kind === 'nucleotide' ? 'bases' : 'residues'}
                </p>
              </>
            ) : (
              <p className="rounded-2xl bg-surface-2 px-4 py-6 text-center text-xs text-ink-soft">No sequence loaded yet.</p>
            )}
          </Card>

          <Card className="flex-1" title={<PanelTitle icon={ShieldCheck}>Pipeline Audit</PanelTitle>} actions={<ViewDetails to="/app/evaluation" />}>
            <div className="flex items-center gap-4">
              <div
                className="grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full"
                style={{ background: `conic-gradient(#345bd6 ${(passed / checks.length) * 100}%, #dde5fb 0)` }}
                role="img"
                aria-label={`${passed} of ${checks.length} checks passed`}
              >
                <div className="grid h-[84px] w-[84px] place-content-center rounded-full bg-white text-center">
                  <span className="text-2xl font-semibold leading-none tracking-tight text-ink">
                    {passed}/{checks.length}
                  </span>
                  <span className="mt-0.5 text-[11px] text-ink-soft">Checks</span>
                </div>
              </div>
              <ul className="min-w-0 flex-1 space-y-2">
                {checks.map((c) => (
                  <li key={c.label} className="flex items-start gap-2 text-[11px] leading-tight">
                    {c.ok ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-emerald-500 p-0.5 text-white" aria-label="Passed" />
                    ) : (
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-label="Not confirmed" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-ink">{c.label}</span>
                      <span className="block truncate text-ink-soft" title={c.detail}>
                        {c.detail}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p
              className={cn(
                'mt-3 rounded-full px-3 py-1.5 text-center text-xs font-semibold',
                allDone ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
              )}
            >
              {allDone ? 'All checks complete' : backendOnline ? 'Some checks not confirmed' : 'Start the backend for the full audit'}
            </p>
          </Card>
        </div>
      </div>

      {/* Detail workspace */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card
          title={<PanelTitle icon={Activity}>Coupled 5-Organ ODE Kinetics</PanelTitle>}
          className="lg:col-span-2"
          actions={<ViewDetails to="/app/simulation-lab">Full Simulation</ViewDetails>}
        >
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="flex justify-between font-medium text-ink">
                <span>Receptor Affinity (Kd mult)</span>
                <span className="text-brand-600">{affinityMult.toFixed(2)}x</span>
              </span>
              <input
                type="range"
                aria-label="Receptor affinity, Kd multiplier"
                min={0.3}
                max={2.8}
                step={0.05}
                value={affinityMult}
                onChange={(e) => setOdeParam('affinityMult', parseFloat(e.target.value))}
                className="mt-1 w-full accent-brand-600"
              />
            </label>
            <label className="block text-xs">
              <span className="flex justify-between font-medium text-ink">
                <span>Neutralization Pressure</span>
                <span className="text-brand-600">{neutralization.toFixed(2)}x</span>
              </span>
              <input
                type="range"
                aria-label="Neutralization pressure"
                min={0}
                max={2.5}
                step={0.05}
                value={neutralization}
                onChange={(e) => setOdeParam('neutralization', parseFloat(e.target.value))}
                className="mt-1 w-full accent-brand-600"
              />
            </label>
          </div>
          <AccessibleChart summary={odeDescription.summary} table={odeDescription.table} className="h-64">
            <ResponsiveContainer>
              <LineChart accessibilityLayer data={odeResult.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}h`} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="nasal" stroke="#0b0b0c" strokeWidth={2} dot={false} name="Nasal" isAnimationActive={false} />
                <Line type="monotone" dataKey="lung" stroke="#345bd6" strokeWidth={2.5} dot={false} name="Lung" isAnimationActive={false} />
                <Line type="monotone" dataKey="gut" stroke="#059669" strokeWidth={1.75} dot={false} name="Gut" isAnimationActive={false} />
                <Line type="monotone" dataKey="cns" stroke="#dc2626" strokeWidth={1.75} dot={false} name="CNS" isAnimationActive={false} />
                <Line type="monotone" dataKey="liver" stroke="#d97706" strokeWidth={1.75} dot={false} name="Liver" isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </AccessibleChart>
        </Card>

        <Card title={<PanelTitle icon={Layers}>Host-Receptor Expression</PanelTitle>}>
          {receptorData.length === 0 ? (
            <p className="py-24 text-center text-sm text-ink-soft">
              Expression is measured by the backend. Start it to see this chart.
            </p>
          ) : (
            <AccessibleChart summary={receptorDescription.summary} table={receptorDescription.table} className="h-72">
              <ResponsiveContainer>
                <BarChart accessibilityLayer data={receptorData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="organ" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  {receptorGenes.map((gene, i) => (
                    <Bar
                      key={gene}
                      dataKey={gene}
                      fill={RECEPTOR_COLORS[i % RECEPTOR_COLORS.length]}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </AccessibleChart>
          )}
          <p className="mt-2 text-[11px] text-ink-soft">Human Protein Atlas + GTEx, normalized to 100.</p>
        </Card>

        <Card
          title={<PanelTitle icon={ClipboardCheck}>Molecular Escape &amp; Decoy Gate</PanelTitle>}
          actions={<ViewDetails to="/app/sequence-lab">Sequence Lab</ViewDetails>}
        >
          <div className="flex flex-col justify-between rounded-2xl border border-black/[0.06] bg-surface-2 p-4 text-ink">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                3Dmol &amp; PubChem Ready
              </span>
              {selectedMutation && (
                <span className="font-mono text-xs font-semibold text-brand-600">
                  {selectedMutation.mutationCode} · site {selectedMutation.position}
                </span>
              )}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">
              Inspect PubChem 3D small-molecule conformers, chemical descriptors, and RCSB PDB{' '}
              <span className="font-mono font-semibold text-ink">6M0J / 6VXX</span> escape heatmaps.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to="/app/references"
                className="rounded-full bg-brand-600 px-3 py-2.5 text-[11px] font-semibold text-white transition hover:bg-brand-500 sm:py-1.5"
              >
                Open References &amp; 3D
              </Link>
              <Link
                to="/app/sequence-lab"
                className="rounded-full border border-black/[0.08] bg-white px-3 py-2.5 text-[11px] font-semibold text-ink transition hover:bg-surface sm:py-1.5"
              >
                View Mutation 3D
              </Link>
            </div>
          </div>
          <div className="mt-4 max-h-[250px] space-y-2 overflow-y-auto pr-1">
            {mutations.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMutationId(m.id)}
                className={cn(
                  'w-full rounded-xl px-3 py-2 text-left text-xs transition',
                  m.id === selectedMutationId ? 'bg-brand-50 ring-1 ring-brand-600/40' : 'bg-surface hover:bg-surface-3',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">{m.mutationCode}</span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      m.tier === 'THREAT'
                        ? 'bg-red-100 text-red-700'
                        : m.tier === 'UNCERTAIN'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700',
                    )}
                  >
                    {m.tier}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-ink-soft">
                  <span>Escape {Math.round(m.escapeProbability * 100)}%</span>
                  <span>Viability {Math.round(m.viabilityScore * 100)}%</span>
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card title={<PanelTitle icon={Target}>Compartment-wise tropism &amp; ODE peaks</PanelTitle>} className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-b border-slate-100 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Organ Compartment</th>
                  <th className="py-2.5 pr-4 font-semibold">Primary Tissue</th>
                  <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">ACE2 / TMPRSS2</th>
                  <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Entry share</th>
                  <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Live Peak Load</th>
                  <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Time to Peak</th>
                  <th className="py-2.5 font-semibold whitespace-nowrap">240h AUC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ORGAN_PROFILES.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrgan(o.id)}
                    className={cn('cursor-pointer transition', selectedOrgan === o.id ? 'bg-brand-50/70' : 'hover:bg-surface')}
                  >
                    <td className="py-2.5 pr-4 font-medium text-ink whitespace-nowrap">{o.name}</td>
                    <td className="py-2.5 pr-4 text-ink-soft">{o.primaryTissue}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {backend.tropism[o.id]?.receptors.length
                        ? backend.tropism[o.id]!.receptors.slice(0, 2)
                            .map((r) => Math.round(r.value * 100))
                            .join(' / ')
                        : '-'}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{backend.tropism[o.id] ? `${backend.tropism[o.id]?.share.toFixed(1)}%` : '-'}</td>
                    <td className="py-2.5 pr-4 font-semibold text-brand-600 whitespace-nowrap">{odeResult.summary.peaks[o.id].toFixed(3)}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{odeResult.summary.timeToPeakHours[o.id]}h</td>
                    <td className="py-2.5 whitespace-nowrap">{odeResult.summary.aucs[o.id].toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
