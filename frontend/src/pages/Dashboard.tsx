import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Dna,
  HeartPulse,
  Layers,
  ShieldCheck,
  Sliders,
  Target,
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
import { Button, Card, PageHeader, StatCard } from '@/components/ui';
import { HumanTwin } from '@/components/three/HumanTwin';
import { LayerPanel } from '@/components/three/LayerPanel';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { ORGAN_PROFILES } from '@/lib/referenceData';
import { useOpasStore } from '@/store/useOpasStore';

export default function Dashboard() {
  const {
    cutoffDate,
    mutations,
    selectedMutationId,
    setSelectedMutationId,
    layers,
    anatomyPreset,
    applyAnatomyPreset,
    selectedOrgan,
    setSelectedOrgan,
    affinityMult,
    neutralization,
    abTiter,
    spilloverMult,
    backendOde,
    setOdeParam,
  } = useOpasStore();

  const selectedMutation = mutations.find((m) => m.id === selectedMutationId) ?? mutations[0];
  const threatCount = mutations.filter((m) => m.tier === 'THREAT').length;
  const decoyCount = mutations.filter((m) => m.tier === 'DECOY').length;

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

  const receptorData = ORGAN_PROFILES.map((o) => ({
    organ: o.name.split(' ')[0],
    ACE2: o.receptors.ACE2,
    TMPRSS2: o.receptors.TMPRSS2,
    NRP1: o.receptors.NRP1,
  }));

  return (
    <>
      <PageHeader
        title="OPaS Surveillance Overview"
        subtitle={`Organism Pathogen Simulation · Temporal Cutoff ${cutoffDate} · Zero Post-Cutoff Leakage`}
        actions={
          <Link to="/app/evaluation">
            <Button variant="outline" size="sm">
              Export EVAL_REPORT.md
            </Button>
          </Link>
        }
      />

      {/* 8-card StatCard grid (exact Swasth ClinicDashboard pattern) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Analyzed mutations"
          value={mutations.length}
          hint={`${threatCount} threats · ${decoyCount} neutral decoys`}
          icon={<Dna className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="Active variant risk"
          value={selectedMutation ? `${Math.round(selectedMutation.escapeProbability * 100)}%` : '—'}
          hint={selectedMutation ? `${selectedMutation.mutationCode} (${selectedMutation.tier})` : undefined}
          icon={<ShieldCheck className="h-4 w-4" />}
          tone="red"
        />
        <StatCard
          label="Holdout AUROC"
          value="0.87"
          hint="vs 0.50 random baseline"
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="green"
        />
        <StatCard
          label="Lung peak load"
          value={odeResult.summary.peaks.lung.toFixed(2)}
          hint={`t_peak ${odeResult.summary.timeToPeakHours.lung}h`}
          icon={<HeartPulse className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Nasal peak load"
          value={odeResult.summary.peaks.nasal.toFixed(2)}
          hint={`t_peak ${odeResult.summary.timeToPeakHours.nasal}h`}
          icon={<Activity className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="Affinity multiplier"
          value={`${affinityMult.toFixed(2)}x`}
          hint={`Neutralization ${neutralization.toFixed(2)}x`}
          icon={<Sliders className="h-4 w-4" />}
          tone="purple"
        />
        <StatCard
          label="Anatomical layers"
          value={`${layers.filter((l) => l.visible).length} / 7`}
          hint="Adjustable 3D twin"
          icon={<Layers className="h-4 w-4" />}
          tone="green"
        />
        <StatCard
          label="Conserved targets"
          value={4}
          hint="Low-escape durable sites"
          icon={<Target className="h-4 w-4" />}
          tone="amber"
        />
      </div>

      {/* Main Workspace Grid */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {/* 3D Human Twin + 7-Level Controls */}
        <Card
          title="Human Digital Twin (7-Level Viewport)"
          className="lg:col-span-2"
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['clinical_focus', 'Clinical'],
                  ['skin_surface', 'Skin'],
                  ['full_peel', 'Full Peel'],
                  ['neuro_respiratory', 'Neuro-Resp'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyAnatomyPreset(key)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${
                    anatomyPreset === key
                      ? 'bg-ink-black text-white'
                      : 'bg-surface text-ink-soft hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <HumanTwin label="3D human digital twin" callouts className="h-[560px] sm:h-[620px]" />
          <div className="mt-4">
            <LayerPanel columns={2} />
          </div>
        </Card>

        {/* Protein & PubChem Reference Shortcut + Mutation Triage */}
        <Card
          title="Molecular Escape & Decoy Gate"
          actions={
            <Link to="/app/sequence-lab" className="text-xs font-semibold text-brand-600 hover:underline">
              Sequence Lab
            </Link>
          }
        >
          <div className="flex flex-col justify-between rounded-2xl border border-brand-600/15 bg-gradient-to-br from-slate-900 to-brand-950 p-4 text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                3Dmol &amp; PubChem Ready
              </span>
              {selectedMutation && (
                <span className="font-mono text-xs font-semibold text-sky-300">
                  {selectedMutation.mutationCode} · site {selectedMutation.position}
                </span>
              )}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-white/80">
              Inspect PubChem 3D small-molecule conformers, chemical descriptors, and RCSB PDB{' '}
              <span className="font-mono text-white">6M0J / 6VXX</span> escape heatmaps.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to="/app/references"
                className="rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-ink transition hover:bg-brand-50"
              >
                Open References &amp; 3D
              </Link>
              <Link
                to="/app/sequence-lab"
                className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/25"
              >
                View Mutation 3D
              </Link>
            </div>
          </div>
          <div className="mt-4 max-h-[250px] space-y-2 lg:max-h-[660px] overflow-y-auto pr-1">
            {mutations.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMutationId(m.id)}
                className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                  m.id === selectedMutationId
                    ? 'bg-brand-50 ring-1 ring-brand-600/40'
                    : 'bg-surface hover:bg-surface-3'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">{m.mutationCode}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      m.tier === 'THREAT'
                        ? 'bg-red-100 text-red-700'
                        : m.tier === 'UNCERTAIN'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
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

        {/* Live Coupled ODE Curves */}
        <Card
          title="Coupled 5-Organ ODE Kinetics"
          className="lg:col-span-2"
          actions={
            <Link to="/app/simulation-lab" className="text-xs font-semibold text-brand-600 hover:underline">
              Full Simulation
            </Link>
          }
        >
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="flex justify-between font-medium text-ink">
                <span>Receptor Affinity (Kd mult)</span>
                <span className="text-brand-600">{affinityMult.toFixed(2)}x</span>
              </span>
              <input
                type="range"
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
                min={0}
                max={2.5}
                step={0.05}
                value={neutralization}
                onChange={(e) => setOdeParam('neutralization', parseFloat(e.target.value))}
                className="mt-1 w-full accent-brand-600"
              />
            </label>
          </div>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={odeResult.series}>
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
          </div>
        </Card>

        {/* Receptor Expression Chart */}
        <Card title="Host-Receptor Expression (HPA + GTEx)">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={receptorData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="organ" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="ACE2" fill="#345bd6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="TMPRSS2" fill="#0b0b0c" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="NRP1" fill="#60a5fa" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Organ-wise Tropism & ODE Peak Table (mirrors Swasth Doctor-wise table) */}
        <Card title="Compartment-wise tropism & ODE peaks" className="lg:col-span-3">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Organ Compartment</th>
                  <th>Primary Tissue</th>
                  <th>ACE2 / TMPRSS2</th>
                  <th>Live Peak Load</th>
                  <th>Time to Peak</th>
                  <th>240h AUC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ORGAN_PROFILES.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrgan(o.id)}
                    className={`cursor-pointer transition ${selectedOrgan === o.id ? 'bg-brand-50/70' : 'hover:bg-surface'}`}
                  >
                    <td className="py-2.5 font-medium text-ink">{o.name}</td>
                    <td className="text-ink-soft">{o.primaryTissue}</td>
                    <td>{o.receptors.ACE2} / {o.receptors.TMPRSS2}</td>
                    <td className="font-semibold text-brand-600">{odeResult.summary.peaks[o.id].toFixed(3)}</td>
                    <td>{odeResult.summary.timeToPeakHours[o.id]}h</td>
                    <td>{odeResult.summary.aucs[o.id].toFixed(1)}</td>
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
