import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, GitCompare, Play, RotateCcw } from 'lucide-react';
import {
  Area,
  AreaChart,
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
import { toast } from 'sonner';
import { HumanOrganTwin3D } from '@/components/HumanOrganTwin3D';
import { Badge, Button, Card, Field, PageHeader, Select, StatCard, Table, Tabs } from '@/components/ui';
import { errorMessage, fetchSimulationRuns, runSimulation, runWhatIfScenarios } from '@/lib/api';
import { num, shortDate } from '@/lib/format';
import type { PathogenProfile, SimulationPayload } from '@/lib/types';

export default function SimulationLab() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'sliders' | 'whatif' | 'history'>('sliders');
  const [profile, setProfile] = useState<PathogenProfile>('sars_cov_2_spike');
  const [affinity, setAffinity] = useState(1.4);
  const [furin, setFurin] = useState(1.2);
  const [neut, setNeut] = useState(0.35);
  const [escape, setEscape] = useState(0.45);
  const [viab, setViab] = useState(0.92);
  const [horizon, setHorizon] = useState(168);
  const [snapIdx, setSnapIdx] = useState(5);
  const [selectedOrgan, setSelectedOrgan] = useState('lung');

  const [simData, setSimData] = useState<SimulationPayload | null>(null);

  const runs = useQuery({ queryKey: ['sim-runs'], queryFn: () => fetchSimulationRuns(20) });

  const simMut = useMutation({
    mutationFn: () =>
      runSimulation({
        pathogen_profile: profile,
        receptor_affinity: affinity,
        furin_cleavage_factor: furin,
        neutralization_rate: neut,
        antibody_escape: escape,
        viability_factor: viab,
        horizon_hours: horizon,
        include_wildtype_comparison: true,
      }),
    onSuccess: (res) => {
      setSimData(res);
      setSnapIdx(Math.min(5, Math.max(0, res.simulation.timeline_snapshots.length - 1)));
      void qc.invalidateQueries({ queryKey: ['sim-runs'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const whatIfMut = useMutation({
    mutationFn: () =>
      runWhatIfScenarios([
        {
          name: 'Wild-Type Baseline',
          params: {
            pathogen_profile: profile,
            receptor_affinity: 1.0,
            furin_cleavage_factor: 1.0,
            neutralization_rate: 0.35,
            antibody_escape: 0.0,
            viability_factor: 1.0,
            horizon_hours: horizon,
          },
        },
        {
          name: 'Current Variant Sliders',
          params: {
            pathogen_profile: profile,
            receptor_affinity: affinity,
            furin_cleavage_factor: furin,
            neutralization_rate: neut,
            antibody_escape: escape,
            viability_factor: viab,
            horizon_hours: horizon,
          },
        },
        {
          name: 'High-Titer Broad mAb (1.2/hr)',
          params: {
            pathogen_profile: profile,
            receptor_affinity: affinity,
            furin_cleavage_factor: furin,
            neutralization_rate: 1.2,
            antibody_escape: escape * 0.4,
            viability_factor: viab,
            horizon_hours: horizon,
          },
        },
        {
          name: 'Impaired Folding (Viab 0.25)',
          params: {
            pathogen_profile: profile,
            receptor_affinity: affinity,
            furin_cleavage_factor: furin,
            neutralization_rate: neut,
            antibody_escape: escape,
            viability_factor: 0.25,
            horizon_hours: horizon,
          },
        },
      ]),
    onError: (err) => toast.error(errorMessage(err)),
  });

  useEffect(() => {
    simMut.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sim = simData?.simulation;
  const snapshots = sim?.timeline_snapshots ?? [];
  const activeSnap = snapshots[Math.min(snapIdx, Math.max(0, snapshots.length - 1))];

  const curveData = sim
    ? sim.time_hours.map((h, i) => ({
        hour: h,
        nasal: sim.organs.nasal?.pathogen_load[i] ?? 0,
        lung: sim.organs.lung?.pathogen_load[i] ?? 0,
        gut: sim.organs.gut?.pathogen_load[i] ?? 0,
        cns: sim.organs.cns?.pathogen_load[i] ?? 0,
        liver: sim.organs.liver?.pathogen_load[i] ?? 0,
        immune: sim.immune_pressure[i] ?? 0,
      }))
    : [];

  const whatIfData = (whatIfMut.data?.scenarios ?? []).map((sc) => ({
    name: sc.name,
    totalAuc: sc.simulation.total_systemic_auc,
    lungPeak: sc.simulation.organ_metrics.lung?.peak_load ?? 0,
    nasalPeak: sc.simulation.organ_metrics.nasal?.peak_load ?? 0,
  }));

  return (
    <>
      <PageHeader
        title="Coupled Multi-Organ ODE Simulator"
        subtitle="16-variable SciPy solve_ivp (RK45) kinetics linking receptor tropism, antibody neutralization, and systemic spillover."
        actions={
          <>
            <Button
              variant="outline"
              icon={<RotateCcw className="h-4 w-4" />}
              onClick={() => {
                setAffinity(1.0);
                setFurin(1.0);
                setNeut(0.35);
                setEscape(0.2);
                setViab(0.95);
              }}
            >
              Reset WT
            </Button>
            <Button onClick={() => simMut.mutate()} loading={simMut.isPending} icon={<Play className="h-4 w-4" />}>
              Solve ODEs
            </Button>
          </>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'sliders', label: 'Interactive ODE Sliders' },
          { value: 'whatif', label: 'What-If Comparator' },
          { value: 'history', label: 'Saved Runs', count: runs.data?.length },
        ]}
      />

      {tab === 'sliders' && (
        <div className="space-y-6">
          <Card title="Mechanistic Kinetic Parameters">
            <div className="grid gap-5 md:grid-cols-3 lg:grid-cols-6">
              <Field label="Pathogen Profile" className="md:col-span-3 lg:col-span-2">
                <Select value={profile} onChange={(e) => setProfile(e.target.value as PathogenProfile)}>
                  <option value="sars_cov_2_spike">SARS-CoV-2 Spike</option>
                  <option value="influenza">Influenza A (HA)</option>
                  <option value="nipah">Nipah Virus (G)</option>
                  <option value="lassa">Lassa Virus (GPC)</option>
                  <option value="bacterial_amr">Bacterial AMR</option>
                </Select>
              </Field>
              {[
                { label: `Receptor Affinity: ${affinity.toFixed(2)}x`, val: affinity, set: setAffinity, min: 0.2, max: 3.5, step: 0.05 },
                { label: `Furin Priming: ${furin.toFixed(2)}x`, val: furin, set: setFurin, min: 0.5, max: 2.5, step: 0.05 },
                { label: `Neutralization: ${neut.toFixed(2)}/hr`, val: neut, set: setNeut, min: 0.0, max: 2.5, step: 0.05 },
                { label: `Antibody Escape: ${escape.toFixed(2)}`, val: escape, set: setEscape, min: 0.0, max: 0.95, step: 0.05 },
                { label: `Viability Factor: ${viab.toFixed(2)}`, val: viab, set: setViab, min: 0.05, max: 1.15, step: 0.05 },
                { label: `Horizon: ${horizon}h`, val: horizon, set: setHorizon, min: 48, max: 336, step: 24 },
              ].map((s) => (
                <div key={s.label}>
                  <p className="mb-2 text-xs font-medium text-ink">{s.label}</p>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.val}
                    onChange={(e) => s.set(Number(e.target.value))}
                    className="w-full accent-brand-600"
                  />
                </div>
              ))}
            </div>
          </Card>

          {simData && sim && (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard label="Total Systemic AUC" value={num(sim.total_systemic_auc, 2)} hint="Across 5 organs" icon={<FlaskConical className="h-4 w-4" />} />
                <StatCard label="Dominant Organ" value={sim.dominant_organ.toUpperCase()} hint="Peak AUC compartment" tone="red" />
                <StatCard
                  label="vs Wild-Type AUC"
                  value={`${simData.wildtype_comparison?.variant_vs_wildtype_auc_ratio ?? 1}x`}
                  hint={`${simData.wildtype_comparison?.variant_vs_wildtype_auc_delta_pct ?? 0}% delta`}
                  tone={(simData.wildtype_comparison?.variant_vs_wildtype_auc_delta_pct ?? 0) > 0 ? 'amber' : 'green'}
                />
                <StatCard
                  label="Lung Peak Load"
                  value={num(sim.organ_metrics.lung?.peak_load, 3)}
                  hint={`Peak at ${sim.organ_metrics.lung?.time_to_peak_hours ?? 0}h`}
                  tone="blue"
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-5">
                <div className="space-y-3 lg:col-span-2">
                  <HumanOrganTwin3D
                    organs={simData.tropism.organs}
                    selectedOrgan={selectedOrgan}
                    onSelectOrgan={setSelectedOrgan}
                    liveLoads={activeSnap?.organs}
                    heightClass="h-[360px]"
                  />
                  {snapshots.length > 0 && activeSnap && (
                    <Card title={`3D Timeline Scrubber · Hour ${activeSnap.hour}h`}>
                      <input
                        type="range"
                        min={0}
                        max={snapshots.length - 1}
                        step={1}
                        value={snapIdx}
                        onChange={(e) => setSnapIdx(Number(e.target.value))}
                        className="w-full accent-brand-600"
                      />
                      <div className="mt-2 flex justify-between text-[11px] text-ink-soft">
                        <span>0h</span>
                        <span>Immune: {(activeSnap.immune_pressure * 100).toFixed(0)}%</span>
                        <span>{horizon}h</span>
                      </div>
                    </Card>
                  )}
                </div>

                <div className="space-y-4 lg:col-span-3">
                  <Card title="5-Organ Pathogen Load Curves V(t)">
                    <div className="h-64">
                      <ResponsiveContainer>
                        <LineChart data={curveData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                          <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="nasal" stroke="#345bd6" strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="lung" stroke="#dc2626" strokeWidth={2.2} dot={false} />
                          <Line type="monotone" dataKey="gut" stroke="#f59e0b" strokeWidth={1.8} dot={false} />
                          <Line type="monotone" dataKey="cns" stroke="#8b5cf6" strokeWidth={1.8} dot={false} />
                          <Line type="monotone" dataKey="liver" stroke="#10b981" strokeWidth={1.8} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>

                  <Card title="Adaptive Humoral / Clearance Pressure A(t)">
                    <div className="h-40">
                      <ResponsiveContainer>
                        <AreaChart data={curveData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                          <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Area type="monotone" dataKey="immune" stroke="#345bd6" fill="#eef2fd" strokeWidth={2} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'whatif' && (
        <div className="space-y-4">
          <Card
            title="Multi-Scenario What-If Comparison"
            actions={
              <Button onClick={() => whatIfMut.mutate()} loading={whatIfMut.isPending} icon={<GitCompare className="h-4 w-4" />}>
                Run 4-Scenario Comparison
              </Button>
            }
          >
            <p className="mb-4 text-sm text-ink-soft">
              Compares Wild-Type Baseline, your current variant sliders, High-Titer Broad mAb prophylaxis (`1.2/hr`), and impaired-viability decoy (`0.25`) side by side.
            </p>
            {whatIfData.length > 0 && (
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={whatIfData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="totalAuc" name="Total Systemic AUC" fill="#345bd6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="lungPeak" name="Lung Peak Load" fill="#dc2626" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <Table head={['Simulation ID', 'Profile', 'Dominant Organ', 'Total AUC', 'Timestamp']} empty={!runs.data?.length}>
          {(runs.data ?? []).map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 font-mono text-xs">{r.id.slice(0, 12)}…</td>
              <td className="px-4 py-3 text-xs font-medium">{r.pathogen_profile}</td>
              <td className="px-4 py-3">
                <Badge tone="teal">{r.dominant_organ.toUpperCase()}</Badge>
              </td>
              <td className="px-4 py-3 text-xs font-semibold">{num(r.total_systemic_auc, 2)}</td>
              <td className="px-4 py-3 text-xs text-ink-soft">{shortDate(r.created_at)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
