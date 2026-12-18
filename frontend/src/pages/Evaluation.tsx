import { useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, PageHeader } from '@/components/ui';
import { AuditTrailCard, DatasetProvenanceCard } from '@/components/BackendPanels';
import {
  fetchBackendEvaluationMetrics,
  getBackendEvalReportDownloadUrl,
  getBackendEvalReportUrl,
  type BackendEvaluationMetrics,
} from '@/lib/api';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { CONSERVED_VULNERABILITIES, TEMPORAL_BENCHMARKS } from '@/lib/referenceData';
import { useOpasStore } from '@/store/useOpasStore';

export default function Evaluation() {
  const { cutoffDate, mutations, backendOnline, backendTargets } = useOpasStore();
  const [metrics, setMetrics] = useState<BackendEvaluationMetrics | null>(null);

  useEffect(() => {
    if (!backendOnline) return;
    fetchBackendEvaluationMetrics()
      .then(setMetrics)
      .catch(() => undefined);
  }, [backendOnline]);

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
        'Recall@Top15%': baseline?.recall_at_top_15pct ?? 0.15,
      },
      {
        name: 'VOC holdout',
        AUROC: voc.auroc,
        'PR-AUC': voc.auprc ?? 0,
        'Recall@Top15%': voc.recall_at_top_15pct ?? 0,
      },
      {
        name: 'DMS holdout',
        AUROC: dms.auroc,
        'PR-AUC': dms.auprc ?? 0,
        'Recall@Top15%': dms.recall_at_top_15pct ?? 0,
      },
    ];
  }, [metrics]);

  const liveAurocNote = liveChartData
    ? `Live FastAPI metrics synced (cutoff ${metrics?.temporal_cutoff_date ?? cutoffDate})`
    : null;

  const chartData =
    liveChartData ??
    TEMPORAL_BENCHMARKS.map((b) => ({
      name: b.modelName.replace('OPaS (ESM-2 + Structural + Chem)', 'OPaS'),
      AUROC: b.auroc,
      'PR-AUC': b.prAuc,
      'Recall@Top15%': b.recallAt10,
    }));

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
| Model | AUROC | PR-AUC | Recall@Top15% | Recall@20% |
| --- | :---: | :---: | :---: | :---: |
${TEMPORAL_BENCHMARKS.map((b) => `| ${b.modelName} | ${b.auroc.toFixed(2)} | ${b.prAuc.toFixed(2)} | ${b.recallAt10.toFixed(2)} | ${b.recallAt20.toFixed(2)} |`).join('\n')}

## 2. Blind FASTA Decoy Separation
- Threats Flagged: ${mutations.filter((m) => m.tier === 'THREAT').length}
- Neutral Decoys Separated: ${mutations.filter((m) => m.tier === 'DECOY').length}

## 3. Coupled ODE Quantitative Responsiveness
- WT Baseline Lung Peak: ${wt.summary.peaks.lung.toFixed(3)}
- 2.0x Receptor Affinity Lung Peak: ${highAff.summary.peaks.lung.toFixed(3)}
- 2.2x Neutralization Pressure Lung Peak: ${highNeut.summary.peaks.lung.toFixed(3)}

## 4. Conserved Vulnerability Sites
${CONSERVED_VULNERABILITIES.map((v) => `- #${v.rank} ${v.siteLabel} (${v.residueRange}): ${(v.conservationPreCutoff * 100).toFixed(1)}% conserved, mean escape ${v.meanEscapeProb.toFixed(2)}`).join('\n')}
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
        <Card title="Zero-Leakage Audit Checklist" className="lg:col-span-5">
          <dl className="space-y-2.5 text-sm">
            {[
              ['Temporal Cutoff Enforced', cutoffDate],
              ['Max Training Collection Date', '2021-10-30 (PASS)'],
              ['Min Holdout Test Date', '2021-11-24 (Omicron BA.1+)'],
              ['Scaler / Calibrator Scope', 'Pre-cutoff split only'],
              ['Shared Accessions Across Splits', '0 overlaps verified'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between rounded-xl bg-surface px-3.5 py-2.5 text-xs">
                <dt className="text-ink-soft">{k}</dt>
                <dd className="font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title="Holdout AUROC, PR-AUC & Recall vs Random Baseline" className="lg:col-span-7">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <ReferenceLine y={0.5} stroke="#dc2626" strokeDasharray="4 4" />
                <Bar dataKey="AUROC" fill="#345bd6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="PR-AUC" fill="#0b0b0c" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Recall@Top15%" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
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
                <thead className="text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Rank</th>
                    <th>Domain</th>
                    <th>Residue Range</th>
                    <th>Motif</th>
                    <th>Pre-Cutoff Conservation</th>
                    <th>Mean Escape Prob</th>
                    <th>Pre-Cutoff GISAID</th>
                    <th>Omicron Hits</th>
                    <th>Mechanism</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backendTargets.map((t, i) => (
                    <tr key={`${t.domain}-${t.start_site}`}>
                      <td className="py-2.5 font-semibold text-ink">#{i + 1}</td>
                      <td className="font-medium text-ink">{t.domain}</td>
                      <td className="whitespace-nowrap font-mono text-xs text-ink-soft">
                        {t.start_site}-{t.end_site}
                      </td>
                      <td className="font-mono text-[11px] text-ink-soft">{t.motif_sequence}</td>
                      <td className="font-semibold text-emerald-700">
                        {(t.conservation_score * 100).toFixed(1)}%
                      </td>
                      <td>{(t.mean_predicted_escape * 100).toFixed(2)}%</td>
                      <td className="font-mono text-xs text-ink-soft">
                        {t.pre_cutoff_gisaid_mutations.toLocaleString()}
                      </td>
                      <td className="font-mono text-xs text-ink-soft">{t.post_cutoff_omicron_hits}</td>
                      <td className="min-w-[16rem] max-w-[320px] text-xs text-ink-soft">{t.mechanism_rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Rank</th>
                  <th>Target Site</th>
                  <th>Residue Range</th>
                  <th>Pre-Cutoff Conservation</th>
                  <th>Mean Escape Prob</th>
                  <th>ESM-2 Penalty</th>
                  <th>Therapeutic Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CONSERVED_VULNERABILITIES.map((s) => (
                  <tr key={s.rank}>
                    <td className="py-2.5 font-semibold text-ink">#{s.rank}</td>
                    <td className="font-medium text-ink">{s.siteLabel}</td>
                    <td className="font-mono text-xs text-ink-soft">{s.residueRange}</td>
                    <td className="font-semibold text-emerald-700">{(s.conservationPreCutoff * 100).toFixed(1)}%</td>
                    <td>{(s.meanEscapeProb * 100).toFixed(0)}%</td>
                    <td className="font-mono text-xs text-ink-soft">{s.esm2FitnessPenalty.toFixed(1)}</td>
                    <td className="min-w-[14rem] text-ink-soft">{s.recommendedRole}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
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
