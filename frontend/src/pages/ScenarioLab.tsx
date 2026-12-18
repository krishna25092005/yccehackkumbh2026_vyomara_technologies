import { useEffect, useMemo, useState } from 'react';
import { Layers, Play, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';

import { AccessibleChart } from '@/components/AccessibleChart';
import { describeLineChart } from '@/lib/chartSummary';
import { Badge, Button, Card, PageHeader, Select, Spinner } from '@/components/ui';
import {
  compareScenarios,
  fetchSimulationConditions,
  type ScenarioCompareResponse,
  type SimCondition,
  type SimConditionsResponse,
} from '@/lib/api';
import { cn } from '@/lib/cn';

/** Up to four scenarios: beyond that the comparison stops being readable. */
const MAX_SCENARIOS = 4;

const SCENARIO_COLORS = ['#0f766e', '#b45309', '#7c3aed', '#be123c'];

const ORGAN_LABELS: Record<string, string> = {
  nasal: 'Nasal',
  lung: 'Lung',
  gut: 'Gut',
  cns: 'CNS',
  liver: 'Liver',
};

const VERDICT_TONE: Record<string, 'red' | 'amber' | 'gray' | 'green'> = {
  'much worse': 'red',
  worse: 'amber',
  'about the same': 'gray',
  better: 'green',
  'much better': 'green',
};

/** A scenario under construction: one pick per category. */
type Draft = { id: number; picks: Record<string, string> };

let nextDraftId = 1;

function makeDraft(categories: SimConditionsResponse['categories']): Draft {
  const picks: Record<string, string> = {};
  for (const cat of categories) {
    if (cat.baseline_id) picks[cat.category] = cat.baseline_id;
  }
  return { id: nextDraftId++, picks };
}

/** The conditions a draft actually changes, i.e. everything but the baselines. */
function activeConditions(draft: Draft, byId: Map<string, SimCondition>): SimCondition[] {
  return Object.values(draft.picks)
    .map((id) => byId.get(id))
    .filter((c): c is SimCondition => Boolean(c) && !c!.is_baseline);
}

function draftLabel(draft: Draft, byId: Map<string, SimCondition>): string {
  const active = activeConditions(draft, byId);
  return active.length ? active.map((c) => c.label).join(' + ') : 'Baseline';
}

export default function ScenarioLab() {
  const [reference, setReference] = useState<SimConditionsResponse | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [profile, setProfile] = useState('sars_cov_2_spike');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScenarioCompareResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSimulationConditions()
      .then((r) => {
        if (cancelled) return;
        setReference(r);
        setLoadState('ready');
        setDrafts([makeDraft(r.categories), makeDraft(r.categories)]);
        if (r.pathogens.simulatable.length) {
          const preferred = r.pathogens.simulatable.find((p) => p.profile === 'sars_cov_2_spike');
          setProfile((preferred ?? r.pathogens.simulatable[0]).profile);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadState('failed');
      });
    return () => {
      cancelled = true;
    };
    // The catalogue is static for the life of the backend process.
  }, []);

  const byId = useMemo(() => {
    const m = new Map<string, SimCondition>();
    for (const cat of reference?.categories ?? []) {
      for (const c of cat.conditions) m.set(c.id, c);
    }
    return m;
  }, [reference]);

  // Comparing the baseline against itself shows nothing, so the page says so up
  // front instead of letting the run fail on a toast the reader may not catch.
  const nothingToCompare = drafts.every((d) => activeConditions(d, byId).length === 0);

  function setPick(draftId: number, category: string, conditionId: string) {
    setDrafts((prev) =>
      prev.map((d) => (d.id === draftId ? { ...d, picks: { ...d.picks, [category]: conditionId } } : d)),
    );
  }

  async function handleRun() {
    if (!reference) return;
    const payload = drafts.map((d) => ({
      label: draftLabel(d, byId),
      condition_ids: activeConditions(d, byId).map((c) => c.id),
    }));
    if (payload.every((s) => s.condition_ids.length === 0)) {
      toast.error('Change at least one condition — every scenario is currently the baseline.');
      return;
    }
    setRunning(true);
    try {
      const r = await compareScenarios({ pathogen_profile: profile, scenarios: payload });
      if (r.status !== 'ok') {
        toast.error(r.message ?? 'This pathogen cannot be simulated here.');
        setResult(null);
        return;
      }
      setResult(r);
      for (const w of r.warnings ?? []) toast.warning(w);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Scenario comparison failed.');
    } finally {
      setRunning(false);
    }
  }

  const chartData = useMemo(() => {
    if (!result) return [];
    const base = result.scenarios[0];
    return base.time_hours.map((hour, i) => {
      const row: Record<string, number> = { hour };
      result.scenarios.forEach((s, idx) => {
        const total = result.organs.reduce((sum, o) => sum + (s.organ_load_curves[o]?.[i] ?? 0), 0);
        row[`s${idx}`] = Number(total.toFixed(4));
      });
      return row;
    });
  }, [result]);

  const chartDescription = useMemo(
    () =>
      describeLineChart(
        chartData,
        (result?.scenarios ?? []).map((s, idx) => ({
          key: `s${idx}`,
          label: s.is_baseline && !/baseline/i.test(s.label) ? `${s.label} (baseline)` : s.label,
        })),
        {
          xKey: 'hour',
          xLabel: 'Hour',
          xUnit: 'h',
          digits: 3,
          caption: 'Total systemic burden per scenario over the simulated run',
          lead: 'Line chart comparing total systemic pathogen burden across the selected scenarios.',
        },
      ),
    [chartData, result],
  );

  if (loadState === 'loading') {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner label="Loading conditions…" />
      </div>
    );
  }

  if (loadState === 'failed' || !reference) {
    return (
      <div>
        <PageHeader title="Scenario Comparison" />
        <Card>
          <p className="px-5 py-10 text-center text-sm text-ink-soft">
            The backend is unreachable, so the condition catalogue could not be loaded. Start it and
            reload this page.
          </p>
        </Card>
      </div>
    );
  }

  const excluded = reference.pathogens.excluded;

  return (
    <div>
      <PageHeader
        title="Scenario Comparison"
        subtitle="Run one pathogen through different hosts and environments, and see where the course diverges."
        actions={
          <div className="flex flex-col items-start gap-1.5 lg:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                className="w-auto min-w-[14rem]"
                aria-label="Pathogen"
              >
                {reference.pathogens.simulatable.map((p) => (
                  <option key={p.profile} value={p.profile}>
                    {p.catalog_id ? p.catalog_id.replace(/_/g, ' ') : p.profile.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
              {/* aria-disabled rather than disabled: a disabled button drops out of
                  the tab order, so a keyboard user would never find it or its reason. */}
              <Button
                onClick={handleRun}
                loading={running}
                aria-disabled={nothingToCompare || undefined}
                aria-describedby={nothingToCompare ? 'run-comparison-hint' : undefined}
                className={nothingToCompare ? 'opacity-60' : undefined}
                icon={<Play className="h-4 w-4" />}
              >
                Run comparison
              </Button>
            </div>
            {nothingToCompare && (
              // whitespace-normal: PageHeader forces nowrap on its action children.
              <p id="run-comparison-hint" className="max-w-[26rem] whitespace-normal text-[11px] leading-snug text-ink-soft lg:text-right">
                Change a condition in either scenario first — both are on the baseline, so there is
                nothing to compare yet.
              </p>
            )}
          </div>
        }
      />

      {/* -------- scenario builders -------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        {drafts.map((draft, idx) => {
          const active = activeConditions(draft, byId);
          return (
            <Card
              key={draft.id}
              title={
                <span className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: SCENARIO_COLORS[idx % SCENARIO_COLORS.length] }}
                  />
                  Scenario {idx + 1}
                </span>
              }
              actions={
                drafts.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setDrafts((p) => p.filter((d) => d.id !== draft.id))}
                    className="text-xs font-semibold text-ink-soft hover:text-ink"
                  >
                    Remove
                  </button>
                ) : null
              }
            >
              <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
                {reference.categories.map((cat) => {
                  const picked = byId.get(draft.picks[cat.category] ?? '');
                  return (
                    <div key={cat.category}>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                        {cat.label}
                      </label>
                      <Select
                        value={draft.picks[cat.category] ?? ''}
                        onChange={(e) => setPick(draft.id, cat.category, e.target.value)}
                      >
                        {cat.conditions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                      {picked && !picked.is_baseline && (
                        <p className="mt-1 text-[11px] leading-snug text-ink-soft">{picked.summary}</p>
                      )}
                    </div>
                  );
                })}
                <p className="pt-1 text-xs font-medium text-ink">
                  {active.length ? draftLabel(draft, byId) : 'Baseline host, untreated, indoors'}
                </p>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          icon={<Layers className="h-4 w-4" />}
          disabled={drafts.length >= MAX_SCENARIOS}
          onClick={() => setDrafts((p) => [...p, makeDraft(reference.categories)])}
        >
          Add scenario
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<RotateCcw className="h-4 w-4" />}
          onClick={() => {
            setDrafts([makeDraft(reference.categories), makeDraft(reference.categories)]);
            setResult(null);
          }}
        >
          Reset
        </Button>
        {excluded.length > 0 && (
          <span className="text-[11px] text-ink-soft">
            Not available here: {excluded.map((p) => p.catalog_id ?? p.profile).join(', ')} — this
            model seeds in the nasal compartment, so it only answers for airway entry.
          </span>
        )}
      </div>

      {/* -------- results -------- */}
      {result && (
        <div className="mt-6 space-y-4">
          <Card title="Total systemic burden over time">
            <div className="px-2 pb-4 sm:px-4 sm:pb-5">
              <AccessibleChart
                summary={chartDescription.summary}
                table={chartDescription.table}
                className="h-[280px] w-full"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart accessibilityLayer data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                    <XAxis
                      dataKey="hour"
                      tick={{ fontSize: 11 }}
                      tickFormatter={(h: number) => `${Math.round(h / 24)}d`}
                      interval="preserveStartEnd"
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <RechartsTooltip
                      formatter={(v: number, name: string) => {
                        const i = Number(name.replace('s', ''));
                        return [v.toFixed(3), result.scenarios[i]?.label ?? name];
                      }}
                      labelFormatter={(h) => `Hour ${h}`}
                    />
                    {result.scenarios.map((s, idx) => (
                      <Line
                        key={s.label + idx}
                        type="monotone"
                        dataKey={`s${idx}`}
                        stroke={s.is_baseline ? '#64748b' : SCENARIO_COLORS[(idx - 1) % SCENARIO_COLORS.length]}
                        strokeWidth={s.is_baseline ? 2 : 2.5}
                        strokeDasharray={s.is_baseline ? '4 3' : undefined}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </AccessibleChart>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 px-2">
                {result.scenarios.map((s, idx) => (
                  <span key={s.label + idx} className="flex items-center gap-1.5 text-[11px] text-ink-soft">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{
                        background: s.is_baseline
                          ? '#64748b'
                          : SCENARIO_COLORS[(idx - 1) % SCENARIO_COLORS.length],
                      }}
                    />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>
          </Card>

          <Card title="How each scenario differs from baseline">
            <div className="overflow-x-auto px-4 pb-4 sm:px-5 sm:pb-5">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-100 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Scenario</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Total burden</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">vs baseline</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Worst-hit organ</th>
                    {result.organs.map((o) => (
                      <th key={o} className="whitespace-nowrap py-2.5 pr-4 font-semibold">
                        {ORGAN_LABELS[o] ?? o}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.scenarios.map((s, idx) => {
                    const v = s.vs_baseline;
                    const shifted =
                      !s.is_baseline && s.dominant_organ !== result.scenarios[0].dominant_organ;
                    return (
                      <tr key={s.label + idx}>
                        <td className="py-2.5 pr-4 font-medium text-ink">
                          <span className="flex items-center gap-2">
                            <span
                              className="inline-block h-2 w-2 shrink-0 rounded-full"
                              style={{
                                background: s.is_baseline
                                  ? '#64748b'
                                  : SCENARIO_COLORS[(idx - 1) % SCENARIO_COLORS.length],
                              }}
                            />
                            {s.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs">
                          {s.total_systemic_auc.toFixed(2)}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-4">
                          {v ? (
                            <Badge tone={VERDICT_TONE[v.verdict] ?? 'gray'}>
                              {v.total_auc_delta_pct > 0 ? '+' : ''}
                              {v.total_auc_delta_pct.toFixed(0)}% · {v.verdict}
                            </Badge>
                          ) : (
                            <span className="text-xs text-ink-soft">reference</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-4">
                          <span className={cn('text-xs font-semibold', shifted ? 'text-amber-700' : 'text-ink')}>
                            {ORGAN_LABELS[s.dominant_organ] ?? s.dominant_organ}
                            {shifted && ' ↗'}
                          </span>
                        </td>
                        {result.organs.map((o) => (
                          <td key={o} className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-ink-soft">
                            {v ? `${v.organs[o]?.auc_ratio.toFixed(2)}×` : s.organ_metrics[o].auc_load.toFixed(1)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] leading-snug text-ink-soft">
                Organ columns are burden relative to the baseline scenario. A large ratio on an organ
                the baseline barely reaches, such as CNS, is a big change to a very small number —
                read it alongside the baseline row's absolute values.
              </p>
            </div>
          </Card>

          {result.tropism_shift.length > 0 && (
            <Card title="Where the pathogen settles changes">
              <div className="space-y-2 px-4 pb-4 sm:px-5 sm:pb-5">
                {result.tropism_shift.map((t) => (
                  <p key={t.label} className="text-sm text-ink">
                    <span className="font-semibold">{t.label}</span> moves the worst-hit organ from{' '}
                    <Badge tone="gray">{ORGAN_LABELS[t.baseline_dominant_organ] ?? t.baseline_dominant_organ}</Badge>{' '}
                    to <Badge tone="amber">{ORGAN_LABELS[t.dominant_organ] ?? t.dominant_organ}</Badge>
                  </p>
                ))}
                <p className="pt-1 text-[11px] leading-snug text-ink-soft">
                  This is the part a single simulation cannot show: the condition does not only change
                  how much, it changes where.
                </p>
              </div>
            </Card>
          )}

          <Card title="What each condition changed">
            <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
              {result.scenarios
                .filter((s) => !s.is_baseline)
                .map((s, idx) => (
                  <div key={s.label + idx} className="rounded-2xl bg-surface p-3">
                    <p className="text-xs font-semibold text-ink">{s.label}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {Object.entries(s.applied_param_factors).map(([k, v]) => (
                        <Badge key={k} tone={v > 1 ? 'amber' : 'blue'}>
                          {k.replace(/_/g, ' ')} ×{v}
                        </Badge>
                      ))}
                      {Object.entries(s.applied_organ_entry_factors)
                        .filter(([, v]) => Math.abs(v - 1) > 1e-6)
                        .map(([k, v]) => (
                          <Badge key={k} tone="purple">
                            {ORGAN_LABELS[k] ?? k} entry ×{v}
                          </Badge>
                        ))}
                    </div>
                    <div className="mt-2 space-y-1">
                      {s.condition_ids
                        .map((id) => byId.get(id))
                        .filter((c): c is SimCondition => Boolean(c))
                        .map((c) => (
                          <p key={c.id} className="text-[11px] leading-snug text-ink-soft">
                            <span className="font-semibold text-ink">{c.label}:</span> {c.rationale}{' '}
                            <span className="italic">{c.source}</span>
                          </p>
                        ))}
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-xs leading-relaxed text-amber-900">{result.disclaimer}</p>
          </div>
        </div>
      )}
    </div>
  );
}
