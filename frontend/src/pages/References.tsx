import { useEffect, useState, type FormEvent } from 'react';
import {
  Atom,
  BookOpen,
  Box,
  Check,
  Copy,
  Database,
  ExternalLink,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { Compound3DmolViewer } from '@/components/Compound3DmolViewer';
import { Protein3DmolViewer } from '@/components/Protein3DmolViewer';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Spinner } from '@/components/ui';
import {
  fetchBackend3DmolHeatmap,
  fetchBackendBioNeMoStatus,
  fetchBackendConservedTargets,
  fetchBackendDataSources,
  fetchBackendPdbText,
  postRunBackendDiffDock,
  postRunBackendGenMol,
  resolveBackendCompound,
  searchBackendCompounds,
  type BackendBioNeMoStatus,
  type BackendCompoundRecord,
  type BackendCompoundSearchMatch,
  type BackendDataSource,
  type BackendDiffDockResponse,
  type BackendGenMolResponse,
  type BackendTargetRegion,
  type BackendThreeDmolHeatmap,
} from '@/lib/api';

type SectionFilter = 'all' | 'pubchem' | 'protein' | 'sources';

const PUBCHEM_PRESETS = [
  { query: 'nirmatrelvir', label: 'Nirmatrelvir (PF-07321332)' },
  { query: 'camostat', label: 'Camostat' },
  { query: 'aspirin', label: 'Aspirin' },
  { query: 'remdesivir', label: 'Remdesivir' },
  { query: 'ritonavir', label: 'Ritonavir' },
  { query: 'azithromycin', label: 'Azithromycin (2D Fallback)' },
];

function formatNumber(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return Number.isInteger(val) ? String(val) : val.toFixed(digits);
}

function lipinskiSummary(c: BackendCompoundRecord): { label: string; ok: boolean } {
  let violations = 0;
  if (c.molecular_weight != null && c.molecular_weight > 500) violations++;
  if (c.xlogp != null && c.xlogp > 5) violations++;
  if (c.hbond_donors != null && c.hbond_donors > 5) violations++;
  if (c.hbond_acceptors != null && c.hbond_acceptors > 10) violations++;
  if (violations === 0) return { label: 'Lipinski Ro5: Pass (0 violations)', ok: true };
  return {
    label: `Lipinski Ro5: ${violations} violation${violations > 1 ? 's' : ''}`,
    ok: violations <= 1,
  };
}

function CopyTextRow({ label, value }: { label: string; value: string | null | undefined }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  // Captured here because the narrowing above does not reach into the closure.
  const text = value;

  function onCopy() {
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-xl border border-black/[0.06] bg-surface px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
          {label}
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink-soft shadow-sm hover:text-ink"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="mt-1 break-all font-mono text-[11px] text-ink">{value}</p>
    </div>
  );
}

export default function References() {
  const [section, setSection] = useState<SectionFilter>('all');

  // Compound lookup state
  const [queryInput, setQueryInput] = useState('nirmatrelvir');
  const [compound, setCompound] = useState<BackendCompoundRecord | null>(null);
  const [compoundLoading, setCompoundLoading] = useState(false);
  const [compoundError, setCompoundError] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<BackendCompoundSearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  // PDB + 3Dmol + BioNeMo state
  const [pdbId, setPdbId] = useState<'6M0J' | '6VXX'>('6M0J');
  const [colorMode, setColorMode] = useState<'escape' | 'vulnerability'>('escape');
  const [pdbText, setPdbText] = useState<string | null>(null);
  const [heatmap, setHeatmap] = useState<BackendThreeDmolHeatmap | null>(null);
  const [proteinLoading, setProteinLoading] = useState(false);
  const [proteinError, setProteinError] = useState<string | null>(null);

  const [bionemo, setBionemo] = useState<BackendBioNeMoStatus | null>(null);
  const [dockSource, setDockSource] = useState<'active_pubchem' | 'nirmatrelvir' | 'camostat' | 'aspirin_control'>('active_pubchem');
  const [docking, setDocking] = useState(false);
  const [dockResult, setDockResult] = useState<BackendDiffDockResponse | null>(null);
  const [selectedPoseIdx, setSelectedPoseIdx] = useState(0);

  const [genSmiles, setGenSmiles] = useState('C124CN3C1.S3(=O)(=O)CC.C4C#N.[*{12-20}]');
  const [genLoading, setGenLoading] = useState(false);
  const [genResult, setGenResult] = useState<BackendGenMolResponse | null>(null);

  // Targets & Data Provenance
  const [targets, setTargets] = useState<BackendTargetRegion[]>([]);
  const [cocktail, setCocktail] = useState<Record<string, unknown> | null>(null);
  const [dataSources, setDataSources] = useState<BackendDataSource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);

  async function loadCompound(q: string) {
    const cleaned = q.trim();
    if (!cleaned) return;
    setQueryInput(cleaned);
    setCompoundLoading(true);
    setCompoundError(null);
    try {
      const rec = await resolveBackendCompound(cleaned, true);
      setCompound(rec);
    } catch (err) {
      setCompoundError(err instanceof Error ? err.message : 'Failed to resolve compound.');
    } finally {
      setCompoundLoading(false);
    }
  }

  async function handleSearchMatches() {
    const cleaned = queryInput.trim();
    if (!cleaned) return;
    setSearching(true);
    try {
      const res = await searchBackendCompounds(cleaned, 8);
      setSearchMatches(res.matches);
      if (!res.matches.length) {
        toast.info(`No compound matches found for "${cleaned}".`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Compound search failed.');
    } finally {
      setSearching(false);
    }
  }

  function onSubmitCompound(e: FormEvent) {
    e.preventDefault();
    void loadCompound(queryInput);
  }

  async function loadProteinContext(targetPdb: '6M0J' | '6VXX') {
    setProteinLoading(true);
    setProteinError(null);
    try {
      const [txt, map] = await Promise.all([
        fetchBackendPdbText(targetPdb),
        fetchBackend3DmolHeatmap(targetPdb),
      ]);
      setPdbText(txt);
      setHeatmap(map);
    } catch (err) {
      setProteinError(err instanceof Error ? err.message : 'Failed to load RCSB PDB structure.');
    } finally {
      setProteinLoading(false);
    }
  }

  useEffect(() => {
    void loadCompound('nirmatrelvir');
    setSourcesLoading(true);
    void Promise.allSettled([
      fetchBackendBioNeMoStatus().then(setBionemo),
      fetchBackendConservedTargets(6).then((r) => {
        setTargets(r.target_regions ?? []);
        setCocktail(r.orthogonal_combinations?.[0] ?? null);
      }),
      fetchBackendDataSources().then((r) => setDataSources(r.sources ?? [])),
    ]).finally(() => setSourcesLoading(false));
  }, []);

  useEffect(() => {
    void loadProteinContext(pdbId);
  }, [pdbId]);

  async function handleRunDiffDock() {
    setDocking(true);
    try {
      const site_start = pdbId === '6M0J' ? 417 : 950;
      const site_end = pdbId === '6M0J' ? 505 : 1020;

      let res: BackendDiffDockResponse;
      if (dockSource === 'active_pubchem' && compound) {
        if (compound.conformer_available && compound.conformer_sdf) {
          res = await postRunBackendDiffDock({
            pdb_id: pdbId,
            site_start,
            site_end,
            ligand: compound.conformer_sdf,
            ligand_file_type: 'sdf',
            num_poses: 4,
          });
        } else if (compound.smiles) {
          res = await postRunBackendDiffDock({
            pdb_id: pdbId,
            site_start,
            site_end,
            ligand: compound.smiles,
            ligand_file_type: 'txt',
            num_poses: 4,
          });
        } else {
          throw new Error('Selected compound has neither 3D SDF nor SMILES.');
        }
      } else {
        const preset = dockSource === 'active_pubchem' ? 'nirmatrelvir' : dockSource;
        res = await postRunBackendDiffDock({
          pdb_id: pdbId,
          site_start,
          site_end,
          ligand_preset: preset,
          num_poses: 4,
        });
      }
      setDockResult(res);
      setSelectedPoseIdx(0);
      toast.success(`DiffDock returned ${res.pose_count} poses (best confidence: ${res.best_confidence ?? 'n/a'})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'DiffDock request failed.');
    } finally {
      setDocking(false);
    }
  }

  async function handleRunGenMol() {
    setGenLoading(true);
    try {
      const res = await postRunBackendGenMol({
        smiles: genSmiles,
        num_molecules: 8,
        scoring: 'QED',
      });
      setGenResult(res);
      toast.success(`GenMol generated ${res.molecule_count} molecules`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GenMol generation failed.');
    } finally {
      setGenLoading(false);
    }
  }

  const dockedSdf = dockResult?.poses[selectedPoseIdx]?.ligand_sdf ?? null;
  const ro5 = compound ? lipinskiSummary(compound) : null;

  const groupedSources = dataSources.reduce<Record<string, BackendDataSource[]>>((acc, src) => {
    (acc[src.category] ??= []).push(src);
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="References, 3D Structures & Molecular Viewer"
        subtitle="Fetch live 3D conformers and physicochemical profiles, inspect RCSB PDB 3D protein heatmaps with BioNeMo DiffDock, and verify every upstream data source."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All References'],
                ['pubchem', 'Compound 3D & Info'],
                ['protein', 'Protein 3D & DiffDock'],
                ['sources', 'Data Provenance'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  section === key
                    ? 'bg-ink-black text-white'
                    : 'bg-white text-ink-soft shadow-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* ================================================================= */}
      {/* SECTION 1: COMPOUND 3D CONFORMER & COMPLETE COMPOUND INFORMATION    */}
      {/* ================================================================= */}
      {(section === 'all' || section === 'pubchem') && (
        <section className="space-y-4">
          <Card
            title={
              <span className="inline-flex items-center gap-2">
                <Atom className="h-4 w-4 text-brand-600" />
                3D Compound Reference &amp; Chemical Descriptors
              </span>
            }
            actions={
              compound && (
                <a
                  href={`https://pubchem.ncbi.nlm.nih.gov/compound/${compound.compound_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                >
                  Source record {compound.compound_id}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )
            }
          >
            {/* Search & Presets */}
            <form onSubmit={onSubmitCompound} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <Field label="Compound Name, Synonym, or Compound ID">
                  <Input
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    placeholder="e.g. nirmatrelvir, remdesivir, camostat, aspirin, 155903259..."
                  />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={compoundLoading} icon={<Atom className="h-4 w-4" />}>
                  Fetch 3D &amp; Info
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={searching}
                  onClick={() => void handleSearchMatches()}
                  icon={<Search className="h-4 w-4" />}
                >
                  Search Matches
                </Button>
              </div>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                Quick Probes:
              </span>
              {PUBCHEM_PRESETS.map((p) => (
                <button
                  key={p.query}
                  type="button"
                  onClick={() => void loadCompound(p.query)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    compound?.name.toLowerCase().includes(p.query.toLowerCase()) ||
                    queryInput.toLowerCase() === p.query
                      ? 'bg-ink-black text-white'
                      : 'bg-surface text-ink-soft hover:bg-surface-3 hover:text-ink'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {searchMatches.length > 0 && (
              <div className="mt-3 rounded-2xl border border-black/[0.06] bg-surface p-3">
                <p className="mb-2 text-xs font-semibold text-ink">
                  Matching Compound Records (click to load 3D structure &amp; properties):
                </p>
                <div className="flex flex-wrap gap-2">
                  {searchMatches.map((m) => (
                    <button
                      key={m.compound_id}
                      type="button"
                      onClick={() => {
                        setSearchMatches([]);
                        void loadCompound(String(m.compound_id));
                      }}
                      className="rounded-xl bg-white px-3 py-1.5 text-left text-xs shadow-sm ring-1 ring-black/5 transition hover:ring-brand-500"
                    >
                      <span className="font-semibold text-brand-700">CID {m.compound_id}</span>
                      {m.molecular_formula && (
                        <span className="ml-2 font-mono text-ink">{m.molecular_formula}</span>
                      )}
                      {m.molecular_weight != null && (
                        <span className="ml-2 text-ink-soft">{formatNumber(m.molecular_weight)} g/mol</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {compoundError && (
              <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                {compoundError}
              </p>
            )}

            {compoundLoading && !compound ? (
              <Spinner className="py-12" label="Resolving 3D conformer and descriptors..." />
            ) : (
              compound && (
                <div className="mt-5 grid gap-5 lg:grid-cols-12">
                  {/* Left: Live 3Dmol Conformer Canvas */}
                  <div className="lg:col-span-6">
                    <Compound3DmolViewer compound={compound} />
                  </div>

                  {/* Right: Complete compound information panel */}
                  <div className="space-y-4 lg:col-span-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xl font-semibold tracking-tight text-ink">
                            {compound.name}
                          </h3>
                          <Badge tone={compound.conformer_available ? 'green' : 'amber'}>
                            {compound.conformer_available ? '3D SDF Loaded' : '2D / SMILES Only'}
                          </Badge>
                          {ro5 && (
                            <Badge tone={ro5.ok ? 'teal' : 'amber'}>{ro5.label}</Badge>
                          )}
                        </div>
                        {compound.iupac_name && (
                          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                            <strong className="text-ink">IUPAC:</strong> {compound.iupac_name}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Core Properties Grid */}
                    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-3">
                      {[
                        ['Formula', compound.molecular_formula ?? '—', true],
                        ['Mol. Weight', compound.molecular_weight != null ? `${formatNumber(compound.molecular_weight)} g/mol` : '—', false],
                        ['XLogP', formatNumber(compound.xlogp, 2), false],
                        ['TPSA', compound.tpsa != null ? `${formatNumber(compound.tpsa, 1)} Å²` : '—', false],
                        ['Charge / Heavy Atoms', `${compound.charge ?? 0} / ${compound.heavy_atoms ?? '—'}`, false],
                        ['H-Bond D / A', `${compound.hbond_donors ?? '—'} / ${compound.hbond_acceptors ?? '—'}`, false],
                        ['Rotatable Bonds', compound.rotatable_bonds != null ? String(compound.rotatable_bonds) : '—', false],
                        ['Compound ID', String(compound.compound_id), true],
                        ['Docking Mode', compound.conformer_available ? '3D SDF' : 'SMILES txt', false],
                      ].map(([label, val, mono]) => (
                        <div key={String(label)} className="rounded-2xl bg-surface px-3 py-2.5">
                          <p className="text-[11px] font-medium text-ink-soft">{label}</p>
                          <p
                            className={`mt-0.5 truncate text-sm font-semibold text-ink ${
                              mono ? 'font-mono' : ''
                            }`}
                            title={String(val)}
                          >
                            {val}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Structural Strings */}
                    <div className="space-y-2">
                      <CopyTextRow label="Isomeric SMILES" value={compound.smiles} />
                      <CopyTextRow label="Connectivity SMILES" value={compound.connectivity_smiles} />
                      <CopyTextRow label="InChIKey" value={compound.inchi_key} />
                    </div>

                    {/* Synonyms */}
                    {compound.synonyms.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                          Aliases &amp; Synonyms
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {compound.synonyms.slice(0, 8).map((syn) => (
                            <span
                              key={syn}
                              className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] text-ink-soft"
                            >
                              {syn}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 text-xs text-ink-soft">
                      {/* The upstream provider is credited once, in the Data
                          Sources section below, rather than on every card. */}
                      <span>Resolved from the reference registry (cached locally)</span>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<Box className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setDockSource('active_pubchem');
                          if (section === 'pubchem') setSection('all');
                          toast.success(`Selected ${compound.name} (CID ${compound.compound_id}) for BioNeMo DiffDock below.`);
                        }}
                      >
                        Use in DiffDock Docking
                      </Button>
                    </div>
                  </div>
                </div>
              )
            )}
          </Card>
        </section>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: RCSB PDB 3D PROTEIN STRUCTURE & BIONEMO DIFFDOCK        */}
      {/* ================================================================= */}
      {(section === 'all' || section === 'protein') && (
        <section className="mt-6 space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <Card
              title="3D Protein Target Structure (RCSB PDB + Residue Heatmap)"
              className="lg:col-span-7"
              actions={
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={pdbId}
                    onChange={(e) => setPdbId(e.target.value as '6M0J' | '6VXX')}
                    className="w-40 py-1.5 text-xs"
                  >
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
                    Conserved Sites
                  </Button>
                </div>
              }
            >
              {proteinLoading ? (
                <Spinner className="py-12" label="Loading 3D protein coordinates & escape heatmap..." />
              ) : proteinError ? (
                <p className="rounded-2xl bg-red-50 p-4 text-xs text-red-700">{proteinError}</p>
              ) : pdbText && heatmap ? (
                <Protein3DmolViewer
                  pdbText={pdbText}
                  heatmap={heatmap}
                  colorMode={colorMode}
                  dockedLigandSdf={dockedSdf}
                />
              ) : null}

              {cocktail && (
                <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-950">
                      Recommended Orthogonal Cocktail: {String(cocktail.combination_name ?? 'Multi-Domain Pair')}
                    </span>
                    <Badge tone="green">
                      Joint Escape Prob: {String(cocktail.joint_escape_probability ?? '—')}
                    </Badge>
                  </div>
                  {cocktail.therapeutic_strategy ? (
                    <p className="mt-1 text-emerald-900/80">{String(cocktail.therapeutic_strategy)}</p>
                  ) : null}
                </div>
              )}
            </Card>

            <div className="space-y-4 lg:col-span-5">
              <Card
                title="NVIDIA BioNeMo DiffDock NIM"
                actions={
                  <Badge tone={bionemo?.docking_enabled ? 'green' : 'gray'}>
                    {bionemo?.docking_enabled ? 'NIM Ready' : 'Disabled'}
                  </Badge>
                }
              >
                <div className="space-y-3">
                  <Field label="Ligand Input for Docking">
                    <Select
                      value={dockSource}
                      onChange={(e) =>
                        setDockSource(
                          e.target.value as 'active_pubchem' | 'nirmatrelvir' | 'camostat' | 'aspirin_control',
                        )
                      }
                    >
                      {compound && (
                        <option value="active_pubchem">
                          Active Compound: {compound.name} (CID {compound.compound_id})
                        </option>
                      )}
                      <option value="nirmatrelvir">Preset: Nirmatrelvir (Protease Probe)</option>
                      <option value="camostat">Preset: Camostat (TMPRSS2 Probe)</option>
                      <option value="aspirin_control">Preset: Aspirin (Control)</option>
                    </Select>
                  </Field>

                  <Button
                    className="w-full"
                    loading={docking}
                    disabled={!bionemo?.docking_enabled}
                    onClick={() => void handleRunDiffDock()}
                    icon={<Box className="h-4 w-4" />}
                  >
                    Run Live DiffDock onto {pdbId}
                  </Button>

                  {dockResult && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-ink-soft">
                        Target: <strong>{dockResult.target.pdb_id}</strong> Chain {dockResult.target.chain} (
                        {dockResult.target.atom_lines_sent} atoms) · Input:{' '}
                        <span className="font-mono">{dockResult.ligand.file_type}</span>
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {dockResult.poses.map((p, idx) => (
                          <button
                            key={p.rank}
                            type="button"
                            onClick={() => setSelectedPoseIdx(idx)}
                            className={`rounded-2xl border p-2.5 text-left text-xs transition ${
                              idx === selectedPoseIdx
                                ? 'border-brand-600 bg-brand-50 font-semibold text-ink'
                                : 'border-black/10 bg-surface text-ink-soft'
                            }`}
                          >
                            Pose #{p.rank} · Conf {formatNumber(p.confidence, 3)}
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
                  <Badge tone={bionemo?.genmol_enabled ? 'green' : 'amber'}>
                    {bionemo?.genmol_enabled ? 'Enabled' : 'Config Off'}
                  </Badge>
                }
              >
                <div className="space-y-3">
                  <Field
                    label="SAFE / SMILES Fragment Prompt"
                    hint="Requires ENABLE_BIONEMO_GENMOL=true on backend"
                  >
                    <Input
                      value={genSmiles}
                      onChange={(e) => setGenSmiles(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    className="w-full"
                    loading={genLoading}
                    disabled={!bionemo?.genmol_enabled}
                    onClick={() => void handleRunGenMol()}
                    icon={<Sparkles className="h-4 w-4" />}
                  >
                    Generate Candidate Molecules
                  </Button>
                  {genResult && (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pt-1 text-xs">
                      {genResult.molecules.map((m, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2"
                        >
                          <span className="truncate font-mono">{m.smiles}</span>
                          <Badge tone="teal">QED {formatNumber(m.score, 3)}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>

          {targets.length > 0 && (
            <Card
              title="Conserved Low-Escape Epitope Targets (Live Backend Ranking)"
              actions={<Target className="h-4 w-4 text-brand-600" />}
            >
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Domain</th>
                      <th>Sites</th>
                      <th>Motif Sequence</th>
                      <th>Vulnerability</th>
                      <th>Conservation</th>
                      <th>Mean Escape</th>
                      <th>Mechanism</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {targets.map((t) => (
                      <tr key={`${t.domain}-${t.start_site}`}>
                        <td className="py-2.5 font-semibold text-ink">{t.domain}</td>
                        <td className="whitespace-nowrap font-mono text-xs text-ink-soft">
                          {t.start_site}-{t.end_site}
                        </td>
                        <td className="font-mono text-xs text-brand-700">{t.motif_sequence}</td>
                        <td className="font-semibold text-ink">{formatNumber(t.vulnerability_score, 4)}</td>
                        <td className="font-semibold text-emerald-700">
                          {(t.conservation_score * 100).toFixed(1)}%
                        </td>
                        <td>{(t.mean_predicted_escape * 100).toFixed(2)}%</td>
                        <td className="min-w-[16rem] max-w-sm text-xs text-ink-soft">{t.mechanism_rationale}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* SECTION 3: DATA PROVENANCE & EXTERNAL REFERENCES                  */}
      {/* ================================================================= */}
      {(section === 'all' || section === 'sources') && (
        <section className="mt-6">
          <Card
            title={
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-brand-600" />
                External Scientific Data Sources &amp; Provenance
              </span>
            }
            actions={
              <Badge tone="teal">
                <Database className="mr-1 h-3 w-3" />
                {dataSources.length} verified sources
              </Badge>
            }
          >
            {sourcesLoading ? (
              <Spinner className="py-8" label="Loading verified data provenance..." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {Object.entries(groupedSources).map(([category, items]) => (
                  <div key={category} className="space-y-2.5 rounded-2xl bg-surface p-4">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                      {category}
                    </h3>
                    {items.map((src) => (
                      <div
                        key={src.name}
                        className="rounded-xl border border-black/[0.05] bg-white px-3.5 py-3 shadow-sm"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="tap-link inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline"
                          >
                            {src.name}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <span className="text-[11px] font-medium text-ink-soft">
                            {src.licence}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-ink-soft">{src.detail}</p>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      )}
    </>
  );
}
