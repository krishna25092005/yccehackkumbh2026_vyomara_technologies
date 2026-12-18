import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowUpRight, Box, Cpu, Database, Dna, FlaskConical, MessageSquare, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import {
  analyzeSampleFasta,
  errorMessage,
  fetchAuditLogs,
  fetchDatasets,
  fetchEvaluationMetrics,
  fetchHealth,
  fetchSequenceJobs,
  fetchSimulationRuns,
} from '@/lib/api';
import { num, pct, shortDate } from '@/lib/format';
import { Badge, Button, Card, ErrorState, PageHeader, StatCard, StatGridSkeleton } from '@/components/ui';

export default function Dashboard() {
  const qc = useQueryClient();
  const health = useQuery({ queryKey: ['health'], queryFn: fetchHealth });
  const metrics = useQuery({ queryKey: ['eval-metrics'], queryFn: fetchEvaluationMetrics });
  const jobs = useQuery({ queryKey: ['seq-jobs'], queryFn: () => fetchSequenceJobs(6) });
  const sims = useQuery({ queryKey: ['sim-runs'], queryFn: () => fetchSimulationRuns(6) });
  const datasets = useQuery({ queryKey: ['datasets'], queryFn: fetchDatasets });
  const audit = useQuery({ queryKey: ['audit-logs'], queryFn: () => fetchAuditLogs(8) });

  const demoMut = useMutation({
    mutationFn: () => analyzeSampleFasta(0.35),
    onSuccess: (res) => {
      toast.success(`Blind test complete: ${res.summary.threats} threats, ${res.summary.neutral_decoys} decoys`);
      void qc.invalidateQueries({ queryKey: ['seq-jobs'] });
      void qc.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const h = health.data;
  const m = metrics.data;
  const voc = m?.benchmarks.temporal_future_voc_holdout;
  const dms = m?.benchmarks.post_cutoff_dms_escape_holdout;

  const benchmarkChart = voc && dms
    ? [
        {
          name: 'VOC Holdout AUROC',
          PATHOSCOPE: voc.auroc,
          Random: voc.random_baseline.auroc_mean,
        },
        {
          name: 'VOC Recall@15%',
          PATHOSCOPE: voc.recall_at_top_15pct,
          Random: voc.random_baseline.recall_at_top_k_mean,
        },
        {
          name: 'Bloom DMS AUROC',
          PATHOSCOPE: dms.auroc,
          Random: dms.random_baseline.auroc_mean,
        },
        {
          name: 'Starr Folding AUROC',
          PATHOSCOPE: m.benchmarks.starr2020_biophysical_holdout.viable_vs_lethal_auroc,
          Random: 0.5,
        },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="Surveillance Command Center"
        subtitle={
          h
            ? `Strict pre-cutoff ${h.temporal_cutoff_date} · ${h.esm2_model} · ${h.db_backend.toUpperCase()} persistence`
            : 'Loading PATHOSCOPE MED-02 status…'
        }
        actions={
          <>
            <Button onClick={() => demoMut.mutate()} loading={demoMut.isPending} icon={<Dna className="h-4 w-4" />}>
              Run Blind Stage Demo
            </Button>
            <Link to="/app/sequences">
              <Button variant="outline" icon={<ArrowUpRight className="h-4 w-4" />}>
                Open Sequence Lab
              </Button>
            </Link>
          </>
        }
      />

      {health.error && <ErrorState message={errorMessage(health.error)} onRetry={() => health.refetch()} />}

      {!h || !m ? (
        <StatGridSkeleton count={8} />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            label="VOC Holdout AUROC"
            value={num(voc?.auroc, 4)}
            hint={`+${num(voc?.auroc_gain_over_random, 3)} over random`}
            icon={<ShieldCheck className="h-4 w-4" />}
            tone="teal"
          />
          <StatCard
            label="Bloom DMS AUROC"
            value={num(dms?.auroc, 4)}
            hint={`Recall@0.5: ${pct(dms?.recall_at_0_5 ?? 0)}`}
            icon={<Dna className="h-4 w-4" />}
            tone="blue"
          />
          <StatCard
            label="Bacterial AMR AUROC"
            value={num(m.benchmarks.bacterial_ndaro_amr_holdout.protein_group_holdout_metrics.auroc, 4)}
            hint="NCBI NDARO unseen proteins"
            icon={<Cpu className="h-4 w-4" />}
            tone="purple"
          />
          <StatCard
            label="Zero-Leakage Audit"
            value={m.leakage_audits.voc_temporal_holdout.passed ? 'PASS' : 'FAIL'}
            hint={`${m.leakage_audits.voc_temporal_holdout.overlap_count} key overlaps`}
            icon={<ShieldCheck className="h-4 w-4" />}
            tone="green"
          />
          <StatCard
            label="FASTA Jobs Logged"
            value={jobs.data?.length ?? 0}
            hint="SQLite + Supabase synced"
            icon={<Database className="h-4 w-4" />}
            tone="teal"
          />
          <StatCard
            label="Saved ODE Runs"
            value={sims.data?.length ?? 0}
            hint="5-organ coupled RK45"
            icon={<FlaskConical className="h-4 w-4" />}
            tone="amber"
          />
          <StatCard
            label="Curated Datasets"
            value={datasets.data?.count ?? 0}
            hint="EVEscape · HPA · GTEx · NDARO"
            icon={<Activity className="h-4 w-4" />}
            tone="blue"
          />
          <StatCard
            label="BioNeMo DiffDock"
            value={h.extra.bionemo_docking_enabled ? 'READY' : 'OFFLINE'}
            hint={h.gpu_available ? h.gpu_name ?? 'CUDA GPU active' : 'CPU inference'}
            icon={<Box className="h-4 w-4" />}
            tone={h.extra.bionemo_docking_enabled ? 'green' : 'gray'}
          />
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="Temporal Holdout vs Random Baseline" className="lg:col-span-2">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={benchmarkChart} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="PATHOSCOPE" fill="#345bd6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Random" fill="#dadada" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Quick Lab Navigation">
          <div className="space-y-2.5">
            {[
              { to: '/app/sequences', title: 'Sequence Lab', desc: 'Upload FASTA · Viral & Bacterial Decoy Gate', icon: Dna },
              { to: '/app/tropism', title: '3D Organ Twin', desc: 'Three.js body + HPA/GTEx receptor densities', icon: Activity },
              { to: '/app/simulation', title: 'Coupled ODE Lab', desc: 'Interactive sliders & 6-scenario What-If', icon: FlaskConical },
              { to: '/app/targets', title: '3Dmol & BioNeMo', desc: '6M0J/6VXX heatmaps + DiffDock ligand poses', icon: Box },
              { to: '/app/chat', title: 'Researcher Chat', desc: 'Live Ably channels · Presence & FASTA/ODE sharing', icon: MessageSquare },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="group flex items-center justify-between rounded-2xl bg-surface p-3.5 transition hover:bg-brand-50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-600 shadow-soft">
                    <item.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.title}</p>
                    <p className="text-xs text-ink-soft">{item.desc}</p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-ink-soft transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-600" />
              </Link>
            ))}
          </div>
        </Card>

        <Card title="Recent FASTA Surveillance Jobs" className="lg:col-span-2">
          <div className="divide-y divide-black/[0.05]">
            {(jobs.data ?? []).slice(0, 5).map((j) => (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-ink">{j.filename}</p>
                  <p className="text-xs text-ink-soft">
                    {shortDate(j.created_at)} · SHA {j.fasta_sha256.slice(0, 12)}…
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="red">{j.threat_count} threat</Badge>
                  <Badge tone="green">{j.decoy_count} decoy</Badge>
                  <Badge tone="gray">{j.non_viable_count} non-viable</Badge>
                </div>
              </div>
            ))}
            {(jobs.data?.length ?? 0) === 0 && <p className="py-4 text-sm text-ink-soft">No FASTA jobs recorded yet.</p>}
          </div>
        </Card>

        <Card title="Recent Audit Trail">
          <div className="space-y-2.5">
            {(audit.data ?? []).slice(0, 5).map((a) => (
              <div key={a.id} className="rounded-2xl bg-surface p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{a.event_type}</span>
                  <span className="text-ink-soft">{shortDate(a.created_at)}</span>
                </div>
                <p className="mt-1 text-ink-soft">Actor: {a.actor}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
