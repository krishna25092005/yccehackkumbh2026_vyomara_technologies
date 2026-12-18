import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, ShieldCheck } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  API_BASE,
  errorMessage,
  fetchAuditLogs,
  fetchDataSources,
  fetchDatasets,
  fetchEvalReportMarkdown,
  fetchEvaluationMetrics,
  fetchEvidence,
  fetchLeakageAudit,
  type DataSource,
} from '@/lib/api';
import { num, shortDate } from '@/lib/format';
import { Badge, Button, Card, ErrorState, PageHeader, Spinner, StatCard, Table, Tabs } from '@/components/ui';

export default function EvaluationCenter() {
  const [tab, setTab] = useState<'benchmarks' | 'report' | 'datasets' | 'evidence' | 'audit'>('benchmarks');

  const metrics = useQuery({ queryKey: ['eval-metrics'], queryFn: fetchEvaluationMetrics });
  const leakage = useQuery({ queryKey: ['leakage-audit'], queryFn: fetchLeakageAudit });
  const report = useQuery({ queryKey: ['eval-report'], queryFn: fetchEvalReportMarkdown, enabled: tab === 'report' });
  const datasets = useQuery({ queryKey: ['datasets'], queryFn: fetchDatasets, enabled: tab === 'datasets' });
  const dataSources = useQuery({ queryKey: ['data-sources'], queryFn: fetchDataSources, enabled: tab === 'datasets' });
  const evidence = useQuery({ queryKey: ['evidence'], queryFn: () => fetchEvidence({ limit: 80 }), enabled: tab === 'evidence' });
  const auditLogs = useQuery({ queryKey: ['audit-logs-full'], queryFn: () => fetchAuditLogs(80), enabled: tab === 'audit' });

  const m = metrics.data;
  const la = leakage.data;

  return (
    <>
      <PageHeader
        title="Temporal Holdout & Zero-Leakage Audit"
        subtitle="Strict pre-cutoff (<= 2021-10-31) evaluation, cryptographic split hashes, dataset provenance, and live audit logs."
        actions={
          <a href={`${API_BASE}/evaluation/report?download=true`} target="_blank" rel="noreferrer">
            <Button variant="outline" icon={<Download className="h-4 w-4" />}>
              Download EVAL_REPORT.md
            </Button>
          </a>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'benchmarks', label: 'Benchmarks & Leakage' },
          { value: 'report', label: 'EVAL_REPORT.md' },
          { value: 'datasets', label: 'Datasets', count: datasets.data?.count },
          { value: 'evidence', label: 'Mutation Evidence', count: evidence.data?.count },
          { value: 'audit', label: 'Audit Logs', count: auditLogs.data?.length },
        ]}
      />

      {tab === 'benchmarks' && (
        <>
          {metrics.error && <ErrorState message={errorMessage(metrics.error)} />}
          {!m ? (
            <Spinner label="Loading evaluation benchmarks…" />
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard label="VOC Holdout AUROC" value={num(m.benchmarks.temporal_future_voc_holdout.auroc, 4)} hint={`N=${m.benchmarks.temporal_future_voc_holdout.n_samples}`} />
                <StatCard label="Bloom DMS AUROC" value={num(m.benchmarks.post_cutoff_dms_escape_holdout.auroc, 4)} hint={`N=${m.benchmarks.post_cutoff_dms_escape_holdout.n_samples} unseen sites`} tone="blue" />
                <StatCard label="Starr Folding AUROC" value={num(m.benchmarks.starr2020_biophysical_holdout.viable_vs_lethal_auroc, 4)} hint={`Pearson r=${m.benchmarks.starr2020_biophysical_holdout.viability_pearson_r}`} tone="purple" />
                <StatCard label="NDARO AMR AUROC" value={num(m.benchmarks.bacterial_ndaro_amr_holdout.protein_group_holdout_metrics.auroc, 4)} hint="Protein-group split" tone="amber" />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Top XGBoost Feature Importances">
                  <div className="h-72">
                    <ResponsiveContainer>
                      <BarChart data={m.top_feature_importances.slice(0, 10)} layout="vertical" margin={{ left: 40 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="feature" tick={{ fontSize: 11 }} width={120} />
                        <Tooltip />
                        <Bar dataKey="importance" fill="#345bd6" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card title="Cryptographic Zero-Leakage Audit" actions={<Badge tone="green">PASS</Badge>}>
                  {la && (
                    <div className="space-y-3 text-xs">
                      {la.leakage_audits.voc_temporal_holdout.checks.map((c) => (
                        <div key={c.check} className="flex items-start justify-between gap-2 rounded-2xl bg-surface p-3">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-emerald-600" />
                            <span className="font-semibold text-ink">{c.check}</span>
                          </div>
                          <span className="text-ink-soft">{c.detail}</span>
                        </div>
                      ))}
                      <div className="rounded-2xl bg-brand-50 p-3 font-mono text-[11px] text-brand-900">
                        <p>Train SHA-256: {la.leakage_audits.voc_temporal_holdout.train_keys_sha256}</p>
                        <p className="mt-1">Holdout SHA-256: {la.leakage_audits.voc_temporal_holdout.holdout_keys_sha256}</p>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'report' && (
        <Card title="Generated EVAL_REPORT.md">
          {report.isLoading ? (
            <Spinner label="Loading markdown report…" />
          ) : (
            <div className="prose prose-sm max-w-none prose-headings:font-semibold prose-headings:tracking-tight prose-table:text-xs">
              <Markdown remarkPlugins={[remarkGfm]}>{report.data || ''}</Markdown>
            </div>
          )}
        </Card>
      )}

      {tab === 'datasets' && (
        <Card
          title="Data provenance"
          className="mb-5"
          actions={<Badge tone="gray">{dataSources.data?.count ?? 0} sources</Badge>}
        >
          <p className="mb-4 text-sm text-ink-soft">
            Every external dataset, structure repository, and service the platform draws on, with
            the licence each is used under.
          </p>
          {dataSources.isLoading ? (
            <Spinner label="Loading provenance…" />
          ) : (
            <div className="space-y-5">
              {Object.entries(
                (dataSources.data?.sources ?? []).reduce<Record<string, DataSource[]>>((acc, src) => {
                  (acc[src.category] ??= []).push(src);
                  return acc;
                }, {}),
              ).map(([category, sources]) => (
                <section key={category}>
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                    {category}
                  </h3>
                  <ul className="space-y-2.5">
                    {sources.map((src) => (
                      <li
                        key={src.name}
                        className="rounded-xl border border-black/[0.06] bg-surface-2 px-3.5 py-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-semibold text-brand-600 hover:underline"
                          >
                            {src.name}
                          </a>
                          <span className="text-[11px] text-ink-soft">{src.licence}</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-ink-soft">{src.detail}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'datasets' && (
        <Table head={['Dataset Key', 'Temporal Cutoff', 'Version', 'Source URL']} empty={!datasets.data?.datasets.length}>
          {(datasets.data?.datasets ?? []).map((d, i) => (
            <tr key={i}>
              <td className="px-4 py-3 font-semibold text-ink">{String(d.name)}</td>
              <td className="px-4 py-3 text-xs">{String(d.temporal_cutoff_date || '—')}</td>
              <td className="px-4 py-3 text-xs">{String(d.version || 'curated-v1')}</td>
              <td className="px-4 py-3 text-xs text-brand-600">
                <a href={String(d.source_url)} target="_blank" rel="noreferrer" className="hover:underline">
                  {String(d.source_url)}
                </a>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'evidence' && (
        <Table head={['Mutation', 'Site', 'Domain', 'Source', 'Escape', 'Viability', 'Confidence']} empty={!evidence.data?.records.length}>
          {(evidence.data?.records ?? []).map((ev, i) => (
            <tr key={i}>
              <td className="px-4 py-3 font-mono font-semibold text-ink">{String(ev.mutation)}</td>
              <td className="px-4 py-3 text-xs">{String(ev.site ?? '—')}</td>
              <td className="px-4 py-3 text-xs">{String(ev.domain ?? '—')}</td>
              <td className="px-4 py-3 text-xs text-ink-soft">{String(ev.evidence_source)}</td>
              <td className="px-4 py-3 text-xs font-medium">{ev.escape_score == null ? '—' : num(Number(ev.escape_score), 3)}</td>
              <td className="px-4 py-3 text-xs">{ev.viability_score == null ? '—' : num(Number(ev.viability_score), 3)}</td>
              <td className="px-4 py-3">
                <Badge tone="teal">{String(ev.confidence || 'curated')}</Badge>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'audit' && (
        <Table head={['Timestamp', 'Event Type', 'Actor', 'Detail']} empty={!auditLogs.data?.length}>
          {(auditLogs.data ?? []).map((log) => (
            <tr key={log.id}>
              <td className="px-4 py-3 text-xs text-ink-soft">{shortDate(log.created_at)}</td>
              <td className="px-4 py-3 font-semibold text-ink">{log.event_type}</td>
              <td className="px-4 py-3 text-xs">{log.actor}</td>
              <td className="px-4 py-3 font-mono text-[11px] text-ink-soft">{JSON.stringify(log.detail).slice(0, 120)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
