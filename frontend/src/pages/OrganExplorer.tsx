import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AccessibleChart } from '@/components/AccessibleChart';
import { describeBarChart } from '@/lib/chartSummary';
import { Card, PageHeader } from '@/components/ui';
import { HumanTwin } from '@/components/three/HumanTwin';
import { LayerPanel } from '@/components/three/LayerPanel';
import { ORGAN_PROFILES } from '@/lib/referenceData';
import { useOpasStore } from '@/store/useOpasStore';

const TIMELINE_MILESTONES = [
  '2020-06 (Early Baseline)',
  '2021-05 (Delta Receptor Shift)',
  '2021-10 (Pre-Omicron Cutoff)',
  '2022-01 (Holdout Verification)',
];

const RECEPTOR_COLORS = ['#345bd6', '#0b0b0c', '#64748b', '#059669', '#b45309', '#7c3aed'];

export default function OrganExplorer() {
  const {
    selectedOrgan,
    organOnly,
    isolateOrgan,
    anatomyPreset,
    applyAnatomyPreset,
    evidenceTimelineYear,
    setEvidenceTimelineYear,
    backendTropism,
  } = useOpasStore();

  // Anatomy comes from the bundled profiles, which the API does not carry.
  // Every number comes from the backend: receptor expression is measured from
  // HPA and GTEx, so there is no bundled stand-in to fall back to.
  const profiles = useMemo(() => {
    const byOrgan = new Map((backendTropism?.organs ?? []).map((o) => [o.organ, o]));
    return ORGAN_PROFILES.map((profile) => {
      const organ = byOrgan.get(profile.id);
      if (!organ) return { ...profile, expression: null, tropismIndex: null };

      const expression: Record<string, number> = {};
      for (const receptor of organ.receptor_breakdown) {
        expression[receptor.gene_symbol] = Math.round(receptor.normalized_expression * 100);
      }
      return {
        ...profile,
        expression,
        tropismIndex: organ.tropism_entry_index,
        clinicalContextNote: organ.primary_role || profile.clinicalContextNote,
      };
    });
  }, [backendTropism]);

  const hasLiveExpression = profiles.some((p) => p.expression !== null);
  const activeOrgan = profiles.find((o) => o.id === selectedOrgan) ?? profiles[1];

  // Chart whichever receptors the backend actually reported for this pathogen
  // profile, rather than a fixed four that may not apply to it.
  const receptorGenes = useMemo(() => {
    const genes = new Set<string>();
    for (const p of profiles) {
      for (const g of Object.keys(p.expression ?? {})) genes.add(g);
    }
    return [...genes].sort();
  }, [profiles]);

  const chartData = profiles.map((o) => ({
    organ: o.name.split(' ')[0],
    ...(o.expression ?? {}),
  }));

  const chartDescription = describeBarChart(
    chartData,
    'organ',
    receptorGenes.map((gene) => ({ key: gene, label: gene })),
    {
      caption: 'Receptor expression per organ, normalized to 100',
      categoryLabel: 'Organ',
      lead: 'Grouped bar chart of receptor expression across the five compartments, from Human Protein Atlas consensus and GTEx v8, normalized to 100.',
      digits: 0,
    },
  );

  return (
    <>
      <PageHeader
        title="Organ Receptor Explorer"
        subtitle="Human Protein Atlas & GTEx v8 receptor expression across five anatomical compartments with 7-level digital twin controls."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {ORGAN_PROFILES.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => isolateOrgan(o.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  organOnly && selectedOrgan === o.id ? 'bg-ink-black text-white' : 'bg-white text-ink-soft shadow-soft hover:text-ink'
                }`}
              >
                {o.name}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-12">
        <Card
          title="7-Level Human Digital Twin"
          className="xl:col-span-6"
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
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                    anatomyPreset === key ? 'bg-ink-black text-white' : 'bg-surface text-ink-soft'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <HumanTwin label="3D human digital twin" callouts className="h-[600px] sm:h-[640px]" />
          <div className="mt-4">
            <LayerPanel />
          </div>
        </Card>

        <div className="space-y-4 xl:col-span-6">
          <Card title={`${activeOrgan.name} — ${activeOrgan.compartmentLabel}`}>
            <p className="text-xs text-ink-soft">
              {activeOrgan.tropismIndex === null ? (
                'Receptor expression is measured by the backend from HPA and GTEx.'
              ) : (
                <>
                  HPA consensus + GTEx v8 · tropism entry index{' '}
                  <span className="font-semibold text-ink">
                    {activeOrgan.tropismIndex.toFixed(3)}
                  </span>
                </>
              )}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink">{activeOrgan.clinicalContextNote}</p>
            {activeOrgan.expression === null ? (
              <p className="mt-4 rounded-2xl bg-surface px-3 py-6 text-center text-sm text-ink-soft">
                Start the backend to see this organ's measured receptor expression.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Object.entries(activeOrgan.expression).map(([rec, val]) => (
                  <div key={rec} className="rounded-2xl bg-surface p-3">
                    <p className="break-normal text-xs text-ink-soft">{rec}</p>
                    <p className="mt-1 text-2xl font-semibold text-brand-600">{val}</p>
                    <p className="text-[11px] text-ink-soft">norm. nTPM</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Cross-Organ Receptor Expression">
            {!hasLiveExpression ? (
              <p className="py-20 text-center text-sm text-ink-soft">
                Expression is measured by the backend from HPA consensus and GTEx v8.
                Start the backend to see it.
              </p>
            ) : (
              <AccessibleChart summary={chartDescription.summary} table={chartDescription.table} className="h-64">
                <ResponsiveContainer>
                  <BarChart accessibilityLayer data={chartData}>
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
          </Card>

          <Card title="Evidence Timeline">
            <div className="flex flex-wrap gap-2">
              {TIMELINE_MILESTONES.map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => setEvidenceTimelineYear(ms)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    evidenceTimelineYear === ms ? 'bg-ink-black text-white' : 'bg-surface text-ink-soft hover:text-ink'
                  }`}
                >
                  {ms}
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
