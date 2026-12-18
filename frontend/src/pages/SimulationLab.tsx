import { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SimulationHistoryCard } from '@/components/BackendPanels';
import { AccessibleChart } from '@/components/AccessibleChart';
import { describeLineChart } from '@/lib/chartSummary';
import { Button, Card, PageHeader } from '@/components/ui';
import { WhatIfPanel } from '@/components/WhatIfPanel';
import { type SavedSimulationRun } from '@/lib/api';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { ORGAN_PROFILES } from '@/lib/referenceData';
import { useOpasStore } from '@/store/useOpasStore';

export default function SimulationLab() {
  const {
    mutations,
    selectedMutationId,
    selectedOrgan,
    setSelectedOrgan,
    affinityMult,
    neutralization,
    abTiter,
    spilloverMult,
    scrubHour,
    backendOde,
    backendOnline,
    lastSimulationId,
    setOdeParam,
    loadSavedSimulation,
  } = useOpasStore();

  const selectedMutation = mutations.find((m) => m.id === selectedMutationId) ?? mutations[0];

  const baselineResult = useMemo(
    () =>
      solveCoupledOrganOde({
        affinityMult: 1.0,
        neutralization: 1.0,
        abTiter: 0.25,
        spilloverMult: 1.0,
        escapeFactor: 0.0,
        viabilityFactor: 1.0,
      }),
    [],
  );

  const localLiveResult = useMemo(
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
  const liveResult = backendOde ?? localLiveResult;

  const chartDescription = useMemo(
    () =>
      describeLineChart(
        liveResult.series as unknown as Array<Record<string, number>>,
        [
          { key: 'nasal', label: 'Nasal' },
          { key: 'lung', label: 'Lung' },
          { key: 'gut', label: 'Gut' },
          { key: 'cns', label: 'CNS' },
          { key: 'liver', label: 'Liver' },
        ],
        {
          xKey: 'hour',
          xLabel: 'Hour',
          xUnit: 'h',
          caption: 'Pathogen load per compartment over the simulated run',
          lead: 'Line chart of pathogen load in the five compartments under the current what-if settings.',
        },
      ),
    [liveResult.series],
  );

  function reset() {
    setOdeParam('affinityMult', 1.0);
    setOdeParam('neutralization', 1.0);
    setOdeParam('abTiter', 0.25);
    setOdeParam('spilloverMult', 1.0);
    setOdeParam('scrubHour', 72);
  }

  function handleLoadRun(run: SavedSimulationRun) {
    void loadSavedSimulation(run);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      <PageHeader
        title="Coupled 5-Organ ODE Simulation Lab"
        subtitle="Adjust receptor affinity, immune neutralization, and spillover parameters to inspect quantitative shifts across all five compartments."
        actions={
          <Button size="sm" variant="outline" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={reset}>
            Reset to WT Baseline
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card title="Mechanistic Controls" className="space-y-4 lg:col-span-4">
          {[
            { id: 'affinityMult' as const, label: 'Receptor Affinity (Kd mult)', min: 0.2, max: 3.0, step: 0.05, value: affinityMult, suffix: 'x' },
            { id: 'neutralization' as const, label: 'Neutralization Pressure', min: 0.0, max: 2.5, step: 0.05, value: neutralization, suffix: 'x' },
            { id: 'abTiter' as const, label: 'Pre-existing Antibody Titer', min: 0.0, max: 1.0, step: 0.05, value: abTiter, suffix: '' },
            { id: 'spilloverMult' as const, label: 'Inter-Organ Spillover Scale', min: 0.1, max: 2.5, step: 0.05, value: spilloverMult, suffix: 'x' },
            { id: 'scrubHour' as const, label: 'Inspection Time Marker', min: 0, max: 240, step: 6, value: scrubHour, suffix: 'h' },
          ].map((c) => (
            <label key={c.id} className="block text-xs">
              <span className="flex justify-between font-medium text-ink">
                <span>{c.label}</span>
                <span className="font-mono text-brand-600">
                  {c.value.toFixed(c.step >= 1 ? 0 : 2)}{c.suffix}
                </span>
              </span>
              <input
                type="range"
                aria-label={c.label}
                min={c.min}
                max={c.max}
                step={c.step}
                value={c.value}
                onChange={(e) => setOdeParam(c.id, parseFloat(e.target.value))}
                className="mt-1.5 w-full accent-brand-600"
              />
            </label>
          ))}
        </Card>

        <div className="space-y-4 lg:col-span-8">
          <Card
            title={
              <span className="flex flex-wrap items-baseline gap-2">
                <span>Within-Host Pathogen Load Curves (0–240h)</span>
                {backendOde?.solverMs != null && (
                  <span
                    className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700"
                    title="Measured server-side solve time for the coupled 5-organ ODE system"
                  >
                    solved in {backendOde.solverMs.toFixed(0)} ms
                    {backendOde.solverBudgetMs ? ` / ${backendOde.solverBudgetMs.toFixed(0)} ms budget` : ''}
                  </span>
                )}
              </span>
            }
            actions={
              <div className="flex flex-wrap gap-1.5">
                {ORGAN_PROFILES.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelectedOrgan(o.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      selectedOrgan === o.id ? 'bg-ink-black text-white' : 'bg-surface text-ink-soft'
                    }`}
                  >
                    {o.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            }
          >
            <AccessibleChart summary={chartDescription.summary} table={chartDescription.table} className="h-80">
              <ResponsiveContainer>
                <LineChart accessibilityLayer data={liveResult.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="hour" tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}h`} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <ReferenceLine x={Math.round(scrubHour / 6) * 6} stroke="#345bd6" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="nasal" stroke="#0b0b0c" strokeWidth={selectedOrgan === 'nasal' ? 3 : 1.75} dot={false} name="Nasal" isAnimationActive={false} />
                  <Line type="monotone" dataKey="lung" stroke="#345bd6" strokeWidth={selectedOrgan === 'lung' ? 3 : 1.75} dot={false} name="Lung" isAnimationActive={false} />
                  <Line type="monotone" dataKey="gut" stroke="#059669" strokeWidth={selectedOrgan === 'gut' ? 3 : 1.75} dot={false} name="Gut" isAnimationActive={false} />
                  <Line type="monotone" dataKey="cns" stroke="#dc2626" strokeWidth={selectedOrgan === 'cns' ? 3 : 1.75} dot={false} name="CNS" isAnimationActive={false} />
                  <Line type="monotone" dataKey="liver" stroke="#d97706" strokeWidth={selectedOrgan === 'liver' ? 3 : 1.75} dot={false} name="Liver" isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </AccessibleChart>
          </Card>

          <Card title="Quantitative Comparison vs Wild-Type Baseline">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-100 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Compartment</th>
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">WT Peak</th>
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Live Peak</th>
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Peak Delta</th>
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Time to Peak</th>
                    <th className="py-2.5 font-semibold whitespace-nowrap">240h AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ORGAN_PROFILES.map((o) => {
                    const wt = baselineResult.summary.peaks[o.id];
                    const live = liveResult.summary.peaks[o.id];
                    const deltaPct = wt > 0 ? ((live - wt) / wt) * 100 : 0;
                    return (
                      <tr key={o.id}>
                        <td className="py-2.5 pr-4 font-medium text-ink whitespace-nowrap">{o.name}</td>
                        <td className="py-2.5 pr-4 text-ink-soft whitespace-nowrap">{wt.toFixed(3)}</td>
                        <td className="py-2.5 pr-4 font-semibold text-ink whitespace-nowrap">{live.toFixed(3)}</td>
                        <td className={`py-2.5 pr-4 font-semibold whitespace-nowrap ${deltaPct > 2 ? 'text-red-600' : deltaPct < -2 ? 'text-emerald-700' : 'text-ink-soft'}`}>
                          {deltaPct >= 0 ? '+' : ''}{deltaPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pr-4 text-ink-soft whitespace-nowrap">{liveResult.summary.timeToPeakHours[o.id]}h</td>
                        <td className="py-2.5 text-ink-soft whitespace-nowrap">{liveResult.summary.aucs[o.id].toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
      <div className="mt-5">
        <WhatIfPanel
          backendOnline={backendOnline}
          current={{
            receptor_affinity: affinityMult,
            neutralization_rate: neutralization,
            antibody_escape: selectedMutation ? selectedMutation.escapeProbability : 0.4,
            viability_factor: selectedMutation ? selectedMutation.viabilityScore : 0.85,
            systemic_transfer_scale: spilloverMult,
          }}
        />
      </div>
      <div className="mt-5">
        <SimulationHistoryCard
          backendOnline={backendOnline}
          refreshKey={lastSimulationId}
          activeId={lastSimulationId}
          onSelect={handleLoadRun}
        />
      </div>
    </>
  );
}
