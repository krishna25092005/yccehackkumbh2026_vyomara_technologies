import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Box, Sparkles, Target } from 'lucide-react';
import { toast } from 'sonner';
import { Protein3DmolViewer } from '@/components/Protein3DmolViewer';
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Select, Spinner, Table } from '@/components/ui';
import {
  errorMessage,
  fetch3DmolHeatmap,
  fetchBioNeMoStatus,
  fetchPdbText,
  fetchVulnerabilityTargets,
  resolveCompound,
  runBioNeMoDiffDock,
  runBioNeMoGenMol,
} from '@/lib/api';
import { num } from '@/lib/format';
import type { DiffDockResponse, GenMolResponse } from '@/lib/types';

export default function TargetsAnd3DLab() {
  const [pdbId, setPdbId] = useState<'6M0J' | '6VXX'>('6M0J');
  const [colorMode, setColorMode] = useState<'escape' | 'vulnerability'>('escape');
  const [mutatedSites, setMutatedSites] = useState('417,484,501');

  const [ligandPreset, setLigandPreset] = useState<'nirmatrelvir' | 'camostat' | 'aspirin_control'>('nirmatrelvir');
  const [dockResult, setDockResult] = useState<DiffDockResponse | null>(null);
  const [selectedPoseIdx, setSelectedPoseIdx] = useState(0);

  // Identity and computed properties for the selected probe. Also tells the user
  // whether docking gets a real 3D conformer or has to fall back to SMILES.
  const compound = useQuery({
    queryKey: ['compound', ligandPreset],
    queryFn: () => resolveCompound(ligandPreset.replace('_control', ''), false),
    staleTime: Infinity,
    retry: false,
  });

  const [genSmiles, setGenSmiles] = useState('C124CN3C1.S3(=O)(=O)CC.C4C#N.[*{12-20}]');
  const [genResult, setGenResult] = useState<GenMolResponse | null>(null);

  const parsedSites = mutatedSites
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

  const vuln = useQuery({
    queryKey: ['vuln-targets', mutatedSites],
    queryFn: () => fetchVulnerabilityTargets(8, 15, parsedSites),
  });

  const heatmap = useQuery({
    queryKey: ['3dmol-heatmap', pdbId],
    queryFn: () => fetch3DmolHeatmap(pdbId),
  });

  const pdbText = useQuery({
    queryKey: ['pdb-text', pdbId],
    queryFn: () => fetchPdbText(pdbId),
  });

  const bionemoStatus = useQuery({
    queryKey: ['bionemo-status'],
    queryFn: fetchBioNeMoStatus,
  });

  const dockMut = useMutation({
    mutationFn: () =>
      runBioNeMoDiffDock({
        pdb_id: pdbId,
        site_start: pdbId === '6M0J' ? 417 : 950,
        site_end: pdbId === '6M0J' ? 505 : 1020,
        ligand_preset: ligandPreset,
        num_poses: 4,
      }),
    onSuccess: (res) => {
      setDockResult(res);
      setSelectedPoseIdx(0);
      toast.success(`DiffDock returned ${res.pose_count} poses (best confidence: ${res.best_confidence})`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const genMut = useMutation({
    mutationFn: () =>
      runBioNeMoGenMol({
        smiles: genSmiles,
        num_molecules: 8,
        scoring: 'QED',
      }),
    onSuccess: (res) => {
      setGenResult(res);
      toast.success(`GenMol generated ${res.molecule_count} molecules`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const dockedSdf = dockResult?.poses[selectedPoseIdx]?.ligand_sdf ?? null;

  return (
    <>
      <PageHeader
        title="Conserved Targets, 3Dmol.js & BioNeMo NIM"
        subtitle="Identify mutation-intolerant low-escape Spike epitopes, view 3D residue heatmaps, and dock probes via NVIDIA BioNeMo."
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Card
            title="Interactive 3Dmol.js Structure Viewer"
            actions={
              <div className="flex flex-wrap gap-2">
                <Select value={pdbId} onChange={(e) => setPdbId(e.target.value as '6M0J' | '6VXX')} className="w-36 py-1.5 text-xs">
                  <option value="6M0J">6M0J (RBD-ACE2)</option>
                  <option value="6VXX">6VXX (Full Spike)</option>
                </Select>
                <Button
                  size="sm"
                  variant={colorMode === 'escape' ? 'primary' : 'outline'}
                  onClick={() => setColorMode('escape')}
                >
                  Escape Scale
                </Button>
                <Button
                  size="sm"
                  variant={colorMode === 'vulnerability' ? 'primary' : 'outline'}
                  onClick={() => setColorMode('vulnerability')}
                >
                  Conserved Vulnerability
                </Button>
              </div>
            }
          >
            {pdbText.isLoading || heatmap.isLoading ? (
              <Spinner label="Loading RCSB PDB structure & residue scores…" />
            ) : pdbText.error || heatmap.error ? (
              <ErrorState message={errorMessage(pdbText.error || heatmap.error)} />
            ) : pdbText.data && heatmap.data ? (
              <Protein3DmolViewer
                pdbText={pdbText.data}
                heatmap={heatmap.data}
                colorMode={colorMode}
                dockedLigandSdf={dockedSdf}
              />
            ) : null}
          </Card>

          {vuln.data?.orthogonal_combinations[0] && (
            <Card title="Recommended Orthogonal Multi-Domain Cocktail" actions={<Badge tone="green">High Barrier</Badge>}>
              <p className="text-base font-semibold text-ink">{vuln.data.orthogonal_combinations[0].combination_name}</p>
              <p className="mt-1 text-xs text-ink-soft">{vuln.data.orthogonal_combinations[0].therapeutic_strategy}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Badge tone="teal">
                  Joint Escape Prob: {vuln.data.orthogonal_combinations[0].joint_escape_probability}
                </Badge>
                <Badge tone="blue">
                  Top-20% Conserved Omicron Hit Rate: {vuln.data.retrospective_validation.conserved_sites_omicron_hit_rate} vs{' '}
                  {vuln.data.retrospective_validation.non_conserved_sites_omicron_hit_rate}
                </Badge>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card
            title="NVIDIA BioNeMo DiffDock NIM"
            actions={
              <Badge tone={bionemoStatus.data?.docking_enabled ? 'green' : 'gray'}>
                {bionemoStatus.data?.docking_enabled ? 'NIM Ready' : 'Disabled'}
              </Badge>
            }
          >
            <div className="space-y-3">
              <Field label="Probe Small Molecule Preset">
                <Select
                  value={ligandPreset}
                  onChange={(e) => setLigandPreset(e.target.value as 'nirmatrelvir' | 'camostat' | 'aspirin_control')}
                >
                  <option value="nirmatrelvir">Nirmatrelvir (Protease Inhibitor Probe)</option>
                  <option value="camostat">Camostat (TMPRSS2 Inhibitor Probe)</option>
                  <option value="aspirin_control">Aspirin (Small-Molecule Control)</option>
                </Select>
              </Field>

              {compound.data && (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl border border-black/[0.06] bg-surface-2 px-3.5 py-3 text-xs">
                  <div className="col-span-2">
                    <dt className="text-ink-soft">Probe</dt>
                    <dd className="font-semibold text-ink">{compound.data.name}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Formula</dt>
                    <dd className="font-mono text-ink">{compound.data.molecular_formula ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Mol. weight</dt>
                    <dd className="text-ink">{compound.data.molecular_weight ?? '—'} g/mol</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">XLogP</dt>
                    <dd className="text-ink">{compound.data.xlogp ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-soft">Rotatable bonds</dt>
                    <dd className="text-ink">{compound.data.rotatable_bonds ?? '—'}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-ink-soft">Docking input</dt>
                    <dd className="text-ink">
                      {compound.data.conformer_available ? (
                        <>
                          <Badge tone="green">3D conformer</Badge>{' '}
                          <span className="text-ink-soft">
                            experimental geometry, {compound.data.heavy_atoms ?? '?'} heavy atoms
                          </span>
                        </>
                      ) : (
                        <>
                          <Badge tone="amber">SMILES fallback</Badge>{' '}
                          <span className="text-ink-soft">
                            no precomputed 3D record; the docking engine generates a conformer
                          </span>
                        </>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
              <Button
                className="w-full"
                onClick={() => dockMut.mutate()}
                loading={dockMut.isPending}
                disabled={!bionemoStatus.data?.docking_enabled}
                icon={<Box className="h-4 w-4" />}
              >
                Run Live DiffDock onto {pdbId}
              </Button>

              {dockResult && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-ink-soft">
                    Target: {dockResult.target.pdb_id} Chain {dockResult.target.chain} ({dockResult.target.atom_lines_sent} atoms)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {dockResult.poses.map((p, idx) => (
                      <button
                        key={p.rank}
                        type="button"
                        onClick={() => setSelectedPoseIdx(idx)}
                        className={`rounded-2xl border p-2.5 text-left text-xs transition ${
                          idx === selectedPoseIdx ? 'border-brand-600 bg-brand-50 font-semibold' : 'border-black/10 bg-surface'
                        }`}
                      >
                        Pose #{p.rank} · Conf: {num(p.confidence, 3)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card
            title="NVIDIA BioNeMo GenMol NIM"
            actions={
              <Badge tone={bionemoStatus.data?.genmol_enabled ? 'green' : 'amber'}>
                {bionemoStatus.data?.genmol_enabled ? 'Enabled' : 'Config Off'}
              </Badge>
            }
          >
            <div className="space-y-3">
              <Field label="SAFE / SMILES Fragment Prompt" hint="Requires ENABLE_BIONEMO_GENMOL=true on backend">
                <Input value={genSmiles} onChange={(e) => setGenSmiles(e.target.value)} className="font-mono text-xs" />
              </Field>
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => genMut.mutate()}
                loading={genMut.isPending}
                icon={<Sparkles className="h-4 w-4" />}
              >
                Generate Candidate Molecules
              </Button>
              {genResult && (
                <div className="max-h-40 space-y-1.5 overflow-y-auto pt-1 text-xs">
                  {genResult.molecules.map((m, i) => (
                    <div key={i} className="flex items-center justify-between rounded-xl bg-surface px-3 py-2">
                      <span className="truncate font-mono">{m.smiles}</span>
                      <Badge tone="teal">QED {num(m.score, 3)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card title="Highlight Isolate Mutations">
            <Field label="Comma-separated Spike sites" hint="Penalizes windows overlapping your mutant sites">
              <Input value={mutatedSites} onChange={(e) => setMutatedSites(e.target.value)} />
            </Field>
          </Card>
        </div>
      </div>

      <div className="mt-6">
        <Card title="Top Conserved Low-Escape Vulnerability Windows" actions={<Target className="h-4 w-4 text-brand-600" />}>
          <Table head={['Domain', 'Sites', 'Motif Sequence', 'Vulnerability', 'Conservation', 'Mean Escape', 'Status']} empty={!vuln.data?.target_regions.length}>
            {(vuln.data?.target_regions ?? []).map((t) => (
              <tr key={`${t.domain}-${t.start_site}`}>
                <td className="px-4 py-3 font-semibold text-ink">{t.domain}</td>
                <td className="px-4 py-3 text-xs">
                  {t.start_site}-{t.end_site}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-brand-700">{t.motif_sequence}</td>
                <td className="px-4 py-3 text-xs font-semibold">{num(t.vulnerability_score, 4)}</td>
                <td className="px-4 py-3 text-xs">{num(t.conservation_score, 4)}</td>
                <td className="px-4 py-3 text-xs">{num(t.mean_predicted_escape, 4)}</td>
                <td className="px-4 py-3">
                  <Badge tone={t.is_intact_in_uploaded_isolate ? 'green' : 'amber'}>
                    {t.is_intact_in_uploaded_isolate ? 'Intact' : `Mutated (${t.user_mutated_positions.join(',')})`}
                  </Badge>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
