import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Dna, FileUp, Play, ShieldAlert, Sparkles } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import {
  analyzeFastaFile,
  analyzeFastaText,
  analyzeSampleFasta,
  errorMessage,
  fetchSequenceJob,
  fetchSequenceJobs,
} from '@/lib/api';
import { num, pathogenLabel, pct, shortDate } from '@/lib/format';
import type { FastaJobResponse, SequenceAnalysisResult } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Field, PageHeader, StatCard, StatusBadge, Table, Tabs, Textarea } from '@/components/ui';

const CLASSIFICATION_TONE = {
  threat: 'red',
  neutral_decoy: 'green',
  non_viable: 'gray',
  unmatched: 'amber',
} as const;

const TIER_TONE = {
  critical: 'red',
  high: 'amber',
  moderate: 'blue',
  low_neutral: 'green',
  non_viable: 'gray',
} as const;

const QUICK_RBD_THREAT = `>CUSTOM_RBD_ESCAPE_PROBE\nNITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQIAPGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYFPLQSYGFQPTYGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNF`.replace(
  'QPTYGVGYQPY',
  'QPTYGVGYYPY',
);

export default function SequenceLab() {
  const qc = useQueryClient();
  const [activeJob, setActiveJob] = useState<FastaJobResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [fastaText, setFastaText] = useState(QUICK_RBD_THREAT);
  const [neutRate, setNeutRate] = useState(0.35);
  const [tab, setTab] = useState<'input' | 'history'>('input');

  const jobs = useQuery({ queryKey: ['seq-jobs'], queryFn: () => fetchSequenceJobs(15) });

  const onJobLoaded = (res: FastaJobResponse) => {
    setActiveJob(res);
    setSelectedIdx(0);
    void qc.invalidateQueries({ queryKey: ['seq-jobs'] });
  };

  const sampleMut = useMutation({
    mutationFn: () => analyzeSampleFasta(neutRate),
    onSuccess: (res) => {
      onJobLoaded(res);
      toast.success(`Blind FASTA analyzed: ${res.summary.threats} threats, ${res.summary.neutral_decoys} neutral decoys`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const textMut = useMutation({
    mutationFn: () =>
      analyzeFastaText({
        filename: 'pasted_input.fasta',
        fasta_content: fastaText,
        neutralization_rate: neutRate,
        horizon_hours: 168,
      }),
    onSuccess: (res) => {
      onJobLoaded(res);
      toast.success(`Analyzed ${res.summary.total_records} sequence(s)`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => analyzeFastaFile(file, neutRate, 168),
    onSuccess: (res) => {
      onJobLoaded(res);
      toast.success(`Uploaded & analyzed ${res.filename}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const loadJobMut = useMutation({
    mutationFn: (jobId: string) => fetchSequenceJob(jobId),
    onSuccess: (res) => {
      onJobLoaded(res);
      toast.success(`Loaded job ${res.filename}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadMut.mutate(file);
    e.target.value = '';
  };

  const activeSeq: SequenceAnalysisResult | undefined = activeJob?.sequences[selectedIdx];
  const sim = activeJob?.live_organ_simulation.simulation;
  const odeChartData = sim
    ? sim.time_hours.map((h, i) => ({
        hour: h,
        nasal: sim.organs.nasal?.pathogen_load[i] ?? 0,
        lung: sim.organs.lung?.pathogen_load[i] ?? 0,
        gut: sim.organs.gut?.pathogen_load[i] ?? 0,
        cns: sim.organs.cns?.pathogen_load[i] ?? 0,
        liver: sim.organs.liver?.pathogen_load[i] ?? 0,
      }))
    : [];

  return (
    <>
      <PageHeader
        title="Sequence Lab & Blind Decoy Gate"
        subtitle="Upload viral or bacterial FASTA sequences—scored purely from aligned mutations with zero header leakage."
        actions={
          <Button
            onClick={() => sampleMut.mutate()}
            loading={sampleMut.isPending}
            icon={<Sparkles className="h-4 w-4" />}
          >
            One-Click Blind Stage Test (7 isolates)
          </Button>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'input', label: 'Upload / Paste FASTA' },
          { value: 'history', label: 'Saved Jobs', count: jobs.data?.length },
        ]}
      />

      {tab === 'input' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="FASTA Input" className="lg:col-span-2">
            <div className="space-y-4">
              <Field label="Raw FASTA Content (Nucleotide or Protein)">
                <Textarea
                  rows={5}
                  value={fastaText}
                  onChange={(e) => setFastaText(e.target.value)}
                  className="font-mono text-xs"
                  placeholder=">SEQ_01&#10;MFVFLVLLPLVSSQ..."
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-ink-soft">
                    Neutralization Rate ({neutRate.toFixed(2)}/hr):
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={neutRate}
                    onChange={(e) => setNeutRate(Number(e.target.value))}
                    className="accent-brand-600"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface">
                    <FileUp className="h-4 w-4 text-brand-600" />
                    <span>{uploadMut.isPending ? 'Uploading…' : 'Upload .fasta'}</span>
                    <input type="file" accept=".fasta,.fa,.fna,.faa,.txt" className="hidden" onChange={handleFile} />
                  </label>
                  <Button
                    onClick={() => textMut.mutate()}
                    loading={textMut.isPending}
                    icon={<Play className="h-4 w-4" />}
                  >
                    Analyze FASTA Text
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Supported Reference Panels">
            <ul className="space-y-2.5 text-xs text-ink-soft">
              <li className="rounded-2xl bg-surface p-3">
                <p className="font-semibold text-ink">SARS-CoV-2 Spike (YP_009724390.1)</p>
                <p className="mt-0.5">Full genome, CDS, or RBD fragment; pre-cutoff ESM2 + XGBoost escape &amp; Starr viability.</p>
              </li>
              <li className="rounded-2xl bg-surface p-3">
                <p className="font-semibold text-ink">Bacterial AMR (NCBI NDARO)</p>
                <p className="mt-0.5">52 susceptible references + 1,534 resistance point mutations (e.g. acrR, gyrA, bla).</p>
              </li>
              <li className="rounded-2xl bg-surface p-3">
                <p className="font-semibold text-ink">Influenza HA · Nipah G · Lassa GPC</p>
                <p className="mt-0.5">NCBI RefSeq alignment + ESM2 constraint scoring routed to HPA/GTEx organ tropism.</p>
              </li>
            </ul>
          </Card>
        </div>
      ) : (
        <Card title="Persisted Analysis Jobs">
          <div className="divide-y divide-black/[0.05]">
            {(jobs.data ?? []).map((j) => (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-ink">{j.filename}</p>
                  <p className="text-xs text-ink-soft">
                    {shortDate(j.created_at)} · {j.record_count} records · {j.id.slice(0, 8)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="red">{j.threat_count} threat</Badge>
                  <Badge tone="green">{j.decoy_count} decoy</Badge>
                  <Button size="sm" variant="outline" onClick={() => loadJobMut.mutate(j.id)} loading={loadJobMut.isPending}>
                    Load Results
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {!activeJob ? (
        <div className="mt-6">
          <EmptyState
            icon={<Dna className="h-6 w-6" />}
            title="Ready to inspect mutant FASTA mixtures"
            description="Click 'One-Click Blind Stage Test' above to run the 7-isolate benchmark, or upload your own FASTA."
            action={
              <Button onClick={() => sampleMut.mutate()} loading={sampleMut.isPending}>
                Run 7-Isolate Stage Test
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Total Parsed" value={activeJob.summary.total_records} hint={activeJob.filename} icon={<Dna className="h-4 w-4" />} />
            <StatCard label="Threats" value={activeJob.summary.threats} hint="Viable escape / AMR" icon={<ShieldAlert className="h-4 w-4" />} tone="red" />
            <StatCard label="Neutral Decoys" value={activeJob.summary.neutral_decoys} hint="Synonymous / benign" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
            <StatCard label="Non-Viable" value={activeJob.summary.non_viable} hint="Stop gain / truncated" icon={<AlertTriangle className="h-4 w-4" />} tone="gray" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Ranked Isolates" className="lg:col-span-1">
              <div className="space-y-2">
                {activeJob.sequences.map((seq, idx) => (
                  <button
                    key={`${seq.record_id}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition ${
                      idx === selectedIdx
                        ? 'border-brand-600 bg-brand-50/70 shadow-soft'
                        : 'border-black/[0.06] bg-surface hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-ink">{seq.record_id}</span>
                      <StatusBadge status={seq.classification} map={CLASSIFICATION_TONE} />
                    </div>
                    <p className="mt-1 text-xs text-ink-soft">
                      {pathogenLabel(seq.pathogen_match)} · {seq.mutation_count} muts
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-medium">
                      <span>Escape: {num(seq.aggregate_escape_risk, 2)}</span>
                      <span>· Viability: {num(seq.viability_score, 2)}</span>
                      <span>· Aff: {num(seq.receptor_affinity_multiplier, 2)}x</span>
                    </div>
                  </button>
                ))}
              </div>
            </Card>

            {activeSeq && (
              <Card
                title={`Isolate Detail · ${activeSeq.record_id}`}
                className="lg:col-span-2"
                actions={<StatusBadge status={activeSeq.classification} map={CLASSIFICATION_TONE} />}
              >
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl bg-surface p-3">
                    <p className="text-[11px] text-ink-soft">Escape / AMR Risk</p>
                    <p className="mt-1 text-lg font-semibold text-ink">{num(activeSeq.aggregate_escape_risk, 3)}</p>
                  </div>
                  <div className="rounded-2xl bg-surface p-3">
                    <p className="text-[11px] text-ink-soft">Viability</p>
                    <p className="mt-1 text-lg font-semibold text-ink">{num(activeSeq.viability_score, 3)}</p>
                  </div>
                  <div className="rounded-2xl bg-surface p-3">
                    <p className="text-[11px] text-ink-soft">Receptor Mult</p>
                    <p className="mt-1 text-lg font-semibold text-ink">{num(activeSeq.receptor_affinity_multiplier, 2)}x</p>
                  </div>
                  <div className="rounded-2xl bg-surface p-3">
                    <p className="text-[11px] text-ink-soft">Identity / Cov</p>
                    <p className="mt-1 text-lg font-semibold text-ink">
                      {pct(activeSeq.identity_fraction, 0)} / {pct(activeSeq.coverage_fraction, 0)}
                    </p>
                  </div>
                </div>

                {activeSeq.bacterial_amr && (
                  <div className="mt-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-4 text-xs">
                    <p className="font-semibold text-brand-900">
                      NCBI NDARO Match: {activeSeq.bacterial_amr.gene_symbol} ({activeSeq.bacterial_amr.matched_accession})
                    </p>
                    <p className="mt-1 text-brand-800">
                      Drug Classes: {activeSeq.bacterial_amr.drug_classes.join(', ')} · Subclasses: {activeSeq.bacterial_amr.drug_subclasses.join(', ')}
                    </p>
                  </div>
                )}

                <div className="mt-4 space-y-1.5">
                  {activeSeq.rationale.map((line, i) => (
                    <p key={i} className="rounded-xl bg-surface px-3 py-2 text-xs text-ink-soft">
                      {line}
                    </p>
                  ))}
                </div>

                <div className="mt-5">
                  <Table head={['Mutation', 'Domain', 'Escape', 'Viability', 'ESM2 LLR', 'Tier']} empty={activeSeq.mutations.length === 0}>
                    {activeSeq.mutations.map((m) => (
                      <tr key={m.mutation}>
                        <td className="px-4 py-3 font-mono font-semibold text-ink">{m.mutation}</td>
                        <td className="px-4 py-3 text-xs text-ink-soft">{m.domain}</td>
                        <td className="px-4 py-3 text-xs font-medium">{num(m.escape_probability, 3)}</td>
                        <td className="px-4 py-3 text-xs">{num(m.viability_score, 3)}</td>
                        <td className="px-4 py-3 text-xs">{num(m.esm2_llr, 2)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={m.risk_tier} map={TIER_TONE} />
                        </td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </Card>
            )}
          </div>

          {sim && (
            <Card
              title={`Coupled 5-Organ ODE Dynamics (Lead Isolate: ${activeJob.lead_isolate_id} · Dominant: ${sim.dominant_organ.toUpperCase()})`}
              actions={
                <div className="flex gap-2">
                  <Link to="/app/tropism">
                    <Button size="sm" variant="outline">
                      View in 3D Twin
                    </Button>
                  </Link>
                  <Link to="/app/targets">
                    <Button size="sm">Inspect 3Dmol Heatmap</Button>
                  </Link>
                </div>
              }
            >
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={odeChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                    <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="nasal" stroke="#345bd6" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="lung" stroke="#dc2626" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="gut" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cns" stroke="#8b5cf6" strokeWidth={1.8} dot={false} />
                    <Line type="monotone" dataKey="liver" stroke="#10b981" strokeWidth={1.8} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
