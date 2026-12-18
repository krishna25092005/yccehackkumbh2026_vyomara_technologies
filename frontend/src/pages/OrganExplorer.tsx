import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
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

  // Prefer the backend's measured expression over the bundled table. The
  // bundled profiles still supply the anatomy copy, which the API does not
  // carry, and stand in entirely when the backend is unreachable.
  const profiles = useMemo(() => {
    const live = backendTropism?.organs;
    if (!live?.length) return ORGAN_PROFILES;

    const byOrgan = new Map(live.map((o) => [o.organ, o]));
    return ORGAN_PROFILES.map((profile) => {
      const organ = byOrgan.get(profile.id);
      if (!organ) return profile;

      const expression = { ...profile.receptors };
      for (const receptor of organ.receptor_breakdown) {
        if (receptor.gene_symbol in expression) {
          const key = receptor.gene_symbol as keyof typeof expression;
          expression[key] = Math.round(receptor.normalized_expression * 100);
        }
      }

      return {
        ...profile,
        receptors: expression,
        baselineTropism: organ.tropism_entry_index,
        dataSource: 'HPA consensus + GTEx v8 (live)',
        clinicalContextNote: organ.primary_role || profile.clinicalContextNote,
      };
    });
  }, [backendTropism]);

  const activeOrgan = profiles.find((o) => o.id === selectedOrgan) ?? profiles[1];

  const chartData = profiles.map((o) => ({
    organ: o.name.split(' ')[0],
    ACE2: o.receptors.ACE2,
    TMPRSS2: o.receptors.TMPRSS2,
    FURIN: o.receptors.FURIN,
    NRP1: o.receptors.NRP1,
  }));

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
              {activeOrgan.dataSource} · tropism entry index{' '}
              <span className="font-semibold text-ink">{activeOrgan.baselineTropism.toFixed(3)}</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink">{activeOrgan.clinicalContextNote}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Object.entries(activeOrgan.receptors).map(([rec, val]) => (
                <div key={rec} className="rounded-2xl bg-surface p-3">
                  <p className="break-normal text-xs text-ink-soft">{rec}</p>
                  <p className="mt-1 text-2xl font-semibold text-brand-600">{val}</p>
                  <p className="text-[11px] text-ink-soft">norm. nTPM</p>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Cross-Organ Receptor Expression">
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="organ" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="ACE2" fill="#345bd6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="TMPRSS2" fill="#0b0b0c" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="FURIN" fill="#64748b" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="NRP1" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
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
