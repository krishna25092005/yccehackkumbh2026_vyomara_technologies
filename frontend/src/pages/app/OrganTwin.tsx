import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HumanOrganTwin3D } from '@/components/HumanOrganTwin3D';
import { Badge, Card, Disclaimer, ErrorState, Field, PageHeader, Select, Spinner, Table } from '@/components/ui';
import { errorMessage, fetchOrganTropism, fetchReceptorTable } from '@/lib/api';
import { num } from '@/lib/format';
import type { PathogenProfile } from '@/lib/types';

export default function OrganTwin() {
  const [profile, setProfile] = useState<PathogenProfile>('sars_cov_2_spike');
  const [affinity, setAffinity] = useState(1.0);
  const [furin, setFurin] = useState(1.0);
  const [selectedOrgan, setSelectedOrgan] = useState<string>('lung');

  const tropism = useQuery({
    queryKey: ['tropism', profile, affinity, furin],
    queryFn: () => fetchOrganTropism(profile, affinity, furin),
  });

  const receptors = useQuery({
    queryKey: ['receptors', selectedOrgan],
    queryFn: () => fetchReceptorTable(selectedOrgan),
  });

  const organs = tropism.data?.organs ?? [];
  const activeOrgan = organs.find((o) => o.organ === selectedOrgan) || organs[0];

  const barData = (activeOrgan?.receptor_breakdown ?? []).map((r) => ({
    gene: r.gene_symbol,
    expression: r.normalized_expression,
    contribution: r.effective_contribution,
  }));

  return (
    <>
      <PageHeader
        title="3D Human Organ Digital Twin"
        subtitle="Human Protein Atlas v24 (Consensus RNA + Normal IHC) & GTEx receptor density mapped onto anatomical organ compartments."
      />

      <Disclaimer className="mb-5">
        Scientific Context: Host receptor expression reflects biological entry susceptibility and barrier attenuation—not a standalone clinical severity diagnosis.
      </Disclaimer>

      <Card className="mb-6">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Pathogen Profile">
            <Select value={profile} onChange={(e) => setProfile(e.target.value as PathogenProfile)}>
              <option value="sars_cov_2_spike">SARS-CoV-2 Spike (ACE2 / TMPRSS2 / FURIN)</option>
              <option value="influenza">Influenza A (ST6GAL1 / ST3GAL4)</option>
              <option value="nipah">Nipah Virus (EFNB2 / EFNB3)</option>
              <option value="lassa">Lassa Virus (DAG1 / LAMP1)</option>
              <option value="bacterial_amr">Bacterial AMR (BSG / ANPEP / FURIN)</option>
            </Select>
          </Field>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink">
              Receptor Affinity Multiplier: <span className="text-brand-600">{affinity.toFixed(2)}x</span>
            </p>
            <input
              type="range"
              min={0.2}
              max={3.5}
              step={0.05}
              value={affinity}
              onChange={(e) => setAffinity(Number(e.target.value))}
              className="w-full accent-brand-600"
            />
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink">
              Furin / Protease Priming: <span className="text-brand-600">{furin.toFixed(2)}x</span>
            </p>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={furin}
              onChange={(e) => setFurin(Number(e.target.value))}
              className="w-full accent-brand-600"
            />
          </div>
        </div>
      </Card>

      {tropism.error && <ErrorState message={errorMessage(tropism.error)} onRetry={() => tropism.refetch()} />}

      {tropism.isLoading ? (
        <Spinner label="Loading HPA/GTEx organ tropism…" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <HumanOrganTwin3D organs={organs} selectedOrgan={selectedOrgan} onSelectOrgan={setSelectedOrgan} />
          </div>

          <div className="space-y-4 lg:col-span-3">
            <div className="grid gap-3 sm:grid-cols-5">
              {organs.map((o) => (
                <button
                  key={o.organ}
                  type="button"
                  onClick={() => setSelectedOrgan(o.organ)}
                  className={`rounded-3xl border p-3.5 text-left transition ${
                    o.organ === selectedOrgan
                      ? 'border-brand-600 bg-brand-600 text-white shadow-lift'
                      : 'border-black/[0.05] bg-white text-ink shadow-soft hover:-translate-y-0.5'
                  }`}
                >
                  <p className={`text-[11px] font-semibold uppercase ${o.organ === selectedOrgan ? 'text-white/75' : 'text-ink-soft'}`}>
                    {o.organ}
                  </p>
                  <p className="mt-1 text-xl font-semibold">{num(o.tropism_entry_index, 3)}</p>
                  <p className={`mt-1 text-[11px] ${o.organ === selectedOrgan ? 'text-brand-100' : 'text-ink-soft'}`}>
                    {o.relative_tropism_share_pct}% share
                  </p>
                </button>
              ))}
            </div>

            {activeOrgan && (
              <Card
                title={`${activeOrgan.label} · Receptor Breakdown`}
                actions={<Badge tone="teal">Barrier: {activeOrgan.physiological_barrier_factor}x</Badge>}
              >
                <p className="mb-4 text-xs text-ink-soft">{activeOrgan.primary_role}</p>
                <div className="h-56">
                  <ResponsiveContainer>
                    <BarChart data={barData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e6e6e6" />
                      <XAxis dataKey="gene" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="expression" name="HPA/GTEx Norm Expr" fill="#90a8ef" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="contribution" name="Weighted Entry Contrib" fill="#345bd6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      <div className="mt-6">
        <Card title={`Raw Curated HPA + GTEx + IHC Table (${selectedOrgan.toUpperCase()})`}>
          <Table head={['Gene', 'Consensus nTPM', 'GTEx nTPM', 'IHC Score', 'IHC Level', 'Norm Index', 'Tissues']} empty={!receptors.data?.records.length}>
            {(receptors.data?.records ?? []).map((r, i) => (
              <tr key={i}>
                <td className="px-4 py-3 font-semibold text-ink">{String(r.gene_symbol)}</td>
                <td className="px-4 py-3 text-xs">{num(Number(r.hpa_consensus_mean_ntpm), 1)}</td>
                <td className="px-4 py-3 text-xs">{num(Number(r.gtex_mean_ntpm), 1)}</td>
                <td className="px-4 py-3 text-xs">{r.hpa_ihc_max_score == null ? '—' : String(r.hpa_ihc_max_score)}</td>
                <td className="px-4 py-3 text-xs">{String(r.hpa_ihc_levels || '—')}</td>
                <td className="px-4 py-3 text-xs font-semibold text-brand-700">{num(Number(r.normalized_expression_index), 3)}</td>
                <td className="px-4 py-3 text-xs text-ink-soft">{String(r.source_tissues_rna || '')}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
