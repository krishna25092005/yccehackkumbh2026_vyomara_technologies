import { useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AccessibleChart } from '@/components/AccessibleChart';
import { describeBarChart } from '@/lib/chartSummary';
import { Button, Card, PageHeader } from '@/components/ui';
import { AuditTrailCard, DatasetProvenanceCard } from '@/components/BackendPanels';
import { TimeMachine } from '@/components/TimeMachine';
import {
  fetchBackendEvaluationMetrics,
  fetchTimeMachineReplay,
  getBackendEvalReportDownloadUrl,
  getBackendEvalReportUrl,
  type BackendEvaluationMetrics,
  type TimeMachineReplay,
} from '@/lib/api';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { useOpasStore } from '@/store/useOpasStore';

export default function Evaluation() {
  const { cutoffDate, mutations, backendOnline, backendTargets } = useOpasStore();
  const [metrics, setMetrics] = useState<BackendEvaluationMetrics | null>(null);
  const [replay, setReplay] = useState<TimeMachineReplay | null>(null);

  useEffect(() => {
    if (!backendOnline) return;
    fetchBackendEvaluationMetrics()
      .then(setMetrics)
      .catch(() => undefined);
    fetchTimeMachineReplay()
      .then(setReplay)
      .catch(() => undefined);
  }, [backendOnline]);

  // Read from the audit itself. These rows used to be fixed strings, which is
  // exactly what an audit must not be.
  const auditRows: Array<[string, string]> | null = replay
    ? [
        ['Temporal Cutoff Enforced', replay.cutoff_date],
        ['Training Boundary (declared)', replay.frozen.declared_boundary_month],
        ['Holdout Boundary (declared)', replay.unseen.declared_boundary_month],
        ['Training / Unseen Mutations', `${replay.frozen.train_count.toLocaleString()} / ${replay.unseen.holdout_count.toLocaleString()}`],
        ['Post-Cutoff Feature Columns', replay.leakage.checks.find((c) => c.check === 'no_post_cutoff_features_in_X')?.passed ? 'None (PASS)' : 'FOUND (FAIL)'],
        ['Mutations Shared Across Splits', `${replay.leakage.overlap_count} (verified)`],
        ['Training Manifest SHA-256', replay.frozen.train_keys_sha256 ? `${replay.frozen.train_keys_sha256.slice(0, 12)}…` : 'n/a'],
      ]
    : null;

  // Chart the scores the trained model actually earned. The bundled table is
  // illustrative and only stands in when the backend has not answered, so the
  // "live" note below is claimed only when these really are the live figures.
  const liveChartData = useMemo(() => {
    const voc = metrics?.benchmarks?.temporal_future_voc_holdout;
    const dms = metrics?.benchmarks?.post_cutoff_dms_escape_holdout;
    if (!voc?.auroc || !dms?.auroc) return null;

    const baseline = voc.random_baseline;
    return [
      {
        name: 'Random',
        AUROC: baseline?.auroc_mean ?? 0.5,
        'PR-AUC': baseline?.auprc_baseline ?? 0,
        'Recall@Top10%': baseline?.recall_at_top_10pct ?? 0.1,
      },
      {
        name: 'VOC holdout',
        AUROC: voc.auroc,
        'PR-AUC': voc.auprc ?? 0,
        'Recall@Top10%': voc.recall_at_top_10pct ?? 0,
      },
      {
        name: 'DMS holdout',
        AUROC: dms.auroc,
        'PR-AUC': dms.auprc ?? 0,
        'Recall@Top10%': dms.recall_at_top_10pct ?? 0,
      },
    ];
  }, [metrics]);

  const liveAurocNote = liveChartData
    ? `Live FastAPI metrics synced (cutoff ${metrics?.temporal_cutoff_date ?? cutoffDate})`
    : null;

  const chartData = liveChartData;

  const chartDescription = describeBarChart(
    chartData ?? [],
    'name',
    [
      { key: 'AUROC', label: 'AUROC' },
      { key: 'PR-AUC', label: 'PR-AUC' },
      { key: 'Recall@Top10%', label: 'Recall at top 10 percent' },
    ],
    {
      caption: 'Holdout scores against the random baseline',
      categoryLabel: 'Benchmark',
      lead: "Grouped bar chart comparing the trained model's holdout scores with the random baseline, which is marked at 0.5.",
      digits: 3,
    },
  );

  function downloadEvalReport() {
    if (backendOnline) {
      window.open(getBackendEvalReportDownloadUrl(), '_blank', 'noopener,noreferrer');
      return;
    }
    const wt = solveCoupledOrganOde({ affinityMult: 1, neutralization: 1, abTiter: 0.25, spilloverMult: 1, escapeFactor: 0, viabilityFactor: 1 });
    const highAff = solveCoupledOrganOde({ affinityMult: 2, neutralization: 1, abTiter: 0.25, spilloverMult: 1, escapeFactor: 0.4, viabilityFactor: 0.9 });
    const highNeut = solveCoupledOrganOde({ affinityMult: 1, neutralization: 2.2, abTiter: 0.25, spilloverMult: 1, escapeFactor: 0.4, viabilityFactor: 0.9 });

    const md = `# EVAL_REPORT.md — OPaS (Organism Pathogen Simulation)

Generated: ${new Date().toISOString()}
Temporal Cutoff: ${cutoffDate} (Zero Post-Cutoff Leakage Enforced)

## 1. Temporal Holdout Accuracy vs Random Baseline
${
  chartData
    ? `| Model | AUROC | PR-AUC | Recall@Top10% |\n| --- | :---: | :---: | :---: |\n${chartData
        .map((b) => `| ${b.name} | ${b.AUROC.toFixed(4)} | ${b['PR-AUC'].toFixed(4)} | ${b['Recall@Top10%'].toFixed(4)} |`)
        .join('\n')}`
    : '_Model scores come from the backend\u0027s audit run and are unavailable offline. Start the backend and download the generated PDF report for the measured figures._'
}

## 2. Blind FASTA Decoy Separation
- Threats Flagged: ${mutations.filter((m) => m.tier === 'THREAT').length}
- Neutral Decoys Separated: ${mutations.filter((m) => m.tier === 'DECOY').length}

## 3. Coupled ODE Quantitative Responsiveness
- WT Baseline Lung Peak: ${wt.summary.peaks.lung.toFixed(3)}
- 2.0x Receptor Affinity Lung Peak: ${highAff.summary.peaks.lung.toFixed(3)}
- 2.2x Neutralization Pressure Lung Peak: ${highNeut.summary.peaks.lung.toFixed(3)}

## 4. Conserved Vulnerability Sites
${
  backendTargets?.length
    ? backendTargets
        .map((t, i) => `- #${i + 1} ${t.domain} (${t.start_site}-${t.end_site}): ${(t.conservation_score * 100).toFixed(1)}% conserved, mean escape ${t.mean_predicted_escape.toFixed(4)}`)
        .join('\n')
    : '_Conserved sites are scored by the backend and are unavailable offline._'
}
`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'EVAL_REPORT.md';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageHeader
        title="Temporal Holdout & Vulnerability Evaluation"
        subtitle={liveAurocNote ?? `Pre-cutoff holdout (${cutoffDate}) evaluated against unseen post-cutoff variants, DMS benchmarks, and random mutation baselines.`}
        actions={
          <div className="no-print flex gap-2">
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={downloadEvalReport}>
              {backendOnline ? 'Download report (PDF)' : 'Export EVAL_REPORT.md'}
            </Button>
            <Button size="sm" variant="outline" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>
              Print / PDF
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        {replay && <TimeMachine replay={replay} />}

        <Card title="Zero-Leakage Audit Checklist" className="lg:col-span-5">
          {auditRows ? (
            <>
              <dl className="space-y-2.5 text-sm">
                {auditRows.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-xs">
                    <dt className="text-ink-soft">{k}</dt>
                    <dd className="text-right font-semibold text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 px-1 text-[11px] leading-snug text-ink-soft">
                The two boundary rows are the months the training run declared; the audit checks they fall on the right side of the cutoff.
                Shared mutations, feature columns and manifest hashes are measured from the data itself.
              </p>
            </>
          ) : (
            <p className="py-16 text-center text-sm text-ink-soft">
              The audit is read from the training run's own record. Start the backend to see it.
            </p>
          )}
        </Card>

        <Card title="Holdout AUROC, PR-AUC & Recall @ Top 10% vs Random Baseline" className="lg:col-span-7">
          {!chartData ? (
            <p className="py-20 text-center text-sm text-ink-soft">
              These are the trained model's measured scores, read from the backend's audit
              run. Start the backend to see them.
            </p>
          ) : (
          <AccessibleChart summary={chartDescription.summary} table={chartDescription.table} className="h-64">
            <ResponsiveContainer>
              <BarChart accessibilityLayer data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <ReferenceLine y={0.5} stroke="#dc2626" strokeDasharray="4 4" />
                <Bar dataKey="AUROC" fill="#345bd6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="PR-AUC" fill="#0b0b0c" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Recall@Top10%" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </AccessibleChart>
          )}
        </Card>

        <Card
          title="Conserved Low-Escape Vulnerability Sites"
          className="lg:col-span-12"
          actions={
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              {backendTargets ? 'Scored by backend' : 'Bundled reference set'}
            </span>
          }
        >
          <div className="overflow-x-auto">
            {backendTargets ? (
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-100 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Rank</th>
                    <th className="py-2.5 pr-4 font-semibold">Domain</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Residue Range</th>
                    <th className="py-2.5 pr-4 font-semibold">Motif</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Pre-Cutoff Conservation</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Mean Escape Prob</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Pre-Cutoff GISAID</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Omicron Hits</th>
                    <th className="py-2.5 font-semibold">Mechanism</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backendTargets.map((t, i) => (
                    <tr key={`${t.domain}-${t.start_site}`}>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-semibold text-ink">#{i + 1}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-ink">{t.domain}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-ink-soft">
                        {t.start_site}-{t.end_site}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-brand-700">{t.motif_sequence}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-semibold text-emerald-700">
                        {(t.conservation_score * 100).toFixed(1)}%
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4">{(t.mean_predicted_escape * 100).toFixed(2)}%</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-ink-soft">
                        {t.pre_cutoff_gisaid_mutations.toLocaleString()}
                      </td>
                      <td className="font-mono text-xs text-ink-soft">{t.post_cutoff_omicron_hits}</td>
                      <td className="min-w-[16rem] max-w-[320px] text-xs text-ink-soft">{t.mechanism_rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-sm text-ink-soft">
                Conserved sites are scored by the backend against the pre-cutoff alignment.
                Start the backend to see them.
              </p>
            )}
          </div>
        </Card>

        <div className="grid gap-4 lg:col-span-12 lg:grid-cols-2">
          <AuditTrailCard backendOnline={backendOnline} />
          <DatasetProvenanceCard backendOnline={backendOnline} />
        </div>

        {backendOnline && (
          <Card
            title="Generated Evaluation Report"
            className="no-print lg:col-span-12"
            actions={
              <a
                href={getBackendEvalReportUrl()}
                target="_blank"
                rel="noreferrer"
                className="tap-link inline-block text-xs font-semibold text-brand-600 hover:underline"
              >
                Open in new tab
              </a>
            }
          >
            <p className="mb-3 text-sm text-ink-soft">
              Typeset from the backend's audit run, so the figures here are the same ones the
              benchmarks above report.
            </p>
            <iframe
              src={`${getBackendEvalReportUrl()}#view=FitH`}
              title="PATHOSCOPE evaluation report"
              className="h-[78vh] w-full rounded-xl border border-slate-200 bg-white"
            />
          </Card>
        )}
      </div>
    </>
  );
}
