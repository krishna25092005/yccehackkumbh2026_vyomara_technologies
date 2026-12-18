export type PathogenProfile =
  | 'sars_cov_2_spike'
  | 'influenza'
  | 'nipah'
  | 'lassa'
  | 'bacterial_amr';

export type Classification = 'threat' | 'neutral_decoy' | 'non_viable' | 'unmatched';

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  temporal_cutoff_date: string;
  esm2_model: string;
  gpu_available: boolean;
  gpu_name: string | null;
  db_backend: string;
  supabase_configured: boolean;
  artifacts_ready: boolean;
  extra: {
    eval_report_exists?: boolean;
    bionemo_docking_enabled?: boolean;
    bionemo_genmol_enabled?: boolean;
  };
}

export interface ScoredMutation {
  mutation: string;
  site: number;
  wt: string;
  mut: string;
  mut_type: string;
  domain: string;
  escape_probability: number;
  viability_score: number;
  predicted_expr_dms: number;
  ace2_affinity_shift: number;
  esm2_llr: number;
  ab_footprint_count: number;
  is_ace2_contact: boolean;
  risk_tier: 'critical' | 'high' | 'moderate' | 'low_neutral' | 'non_viable';
  rationale: string;
}

export interface SequenceAnalysisResult {
  record_id: string;
  description: string;
  seq_type: 'nucleotide' | 'protein';
  length: number;
  sha256: string;
  pathogen_match: string;
  reference_id: string;
  identity_fraction: number;
  coverage_fraction: number;
  classification: Classification;
  risk_category: string;
  aggregate_escape_risk: number;
  viability_score: number;
  receptor_affinity_multiplier: number;
  furin_cleavage_multiplier: number;
  neutralization_escape_factor: number;
  synonymous_nt_changes: number;
  mutation_count: number;
  mutations: ScoredMutation[];
  bacterial_amr: {
    gene_symbol: string;
    matched_accession: string;
    taxgroup: string;
    drug_classes: string[];
    drug_subclasses: string[];
    known_ndaro_hits: Record<string, unknown>[];
  } | null;
  rationale: string[];
  warnings: string[];
}

export interface ReceptorBreakdownItem {
  gene_symbol: string;
  weight: number;
  normalized_expression: number;
  effective_contribution: number;
  hpa_consensus_mean_ntpm: number;
  gtex_mean_ntpm: number;
  hpa_ihc_max_score: number | null;
  hpa_ihc_levels: string;
  data_quality: string;
  source_tissues_rna: string;
  source_tissues_ihc: string;
}

export interface OrganProfile {
  organ: 'nasal' | 'lung' | 'gut' | 'cns' | 'liver';
  label: string;
  position_xyz: [number, number, number];
  primary_role: string;
  raw_receptor_score: number;
  physiological_barrier_factor: number;
  tropism_entry_index: number;
  relative_tropism_share_pct: number;
  dominant_receptors: string[];
  receptor_breakdown: ReceptorBreakdownItem[];
  provenance: string;
}

export interface TropismMapResponse {
  pathogen_profile: string;
  receptor_affinity_multiplier: number;
  furin_cleavage_multiplier: number;
  receptor_weights: Record<string, number>;
  organs: OrganProfile[];
  entry_index_by_organ: Record<string, number>;
}

export interface OrganCurves {
  pathogen_load: number[];
  infected_cell_fraction: number[];
  susceptible_cell_fraction: number[];
}

export interface OrganMetric {
  peak_load: number;
  time_to_peak_hours: number;
  auc_load: number;
  final_load: number;
  max_infected_pct: number;
  tropism_entry_index: number;
  organ_burden_share_pct: number;
}

export interface TimelineSnapshot {
  hour: number;
  immune_pressure: number;
  organs: Record<string, number>;
}

export interface SimulationPayload {
  simulation_id?: string;
  parameters: Record<string, unknown>;
  tropism: TropismMapResponse;
  simulation: {
    time_hours: number[];
    immune_pressure: number[];
    organs: Record<string, OrganCurves>;
    organ_metrics: Record<string, OrganMetric>;
    total_systemic_auc: number;
    dominant_organ: string;
    timeline_snapshots: TimelineSnapshot[];
  };
  wildtype_comparison: {
    wildtype_total_auc: number;
    variant_vs_wildtype_auc_ratio: number;
    variant_vs_wildtype_auc_delta_pct: number;
    wildtype_organs: Record<string, OrganCurves>;
    wildtype_organ_metrics: Record<string, OrganMetric>;
  } | null;
}

export interface VulnerabilityRegion {
  start_site: number;
  end_site: number;
  domain: string;
  motif_sequence: string;
  vulnerability_score: number;
  adjusted_score: number;
  conservation_score: number;
  mean_predicted_escape: number;
  mutation_constraint_score: number;
  pre_cutoff_gisaid_mutations: number;
  post_cutoff_omicron_hits: number;
  user_mutated_positions: number[];
  is_intact_in_uploaded_isolate: boolean;
  mechanism_rationale: string;
}

export interface OrthogonalCombination {
  combination_name: string;
  targets: {
    domain: string;
    range: string;
    motif: string;
    conservation: number;
    escape_risk: number;
  }[];
  joint_escape_probability: number;
  durability_rating: string;
  therapeutic_strategy: string;
}

export interface VulnerabilityResponse {
  target_regions: VulnerabilityRegion[];
  orthogonal_combinations: OrthogonalCombination[];
  retrospective_validation: {
    top_20pct_vulnerability_threshold: number;
    conserved_sites_count: number;
    conserved_sites_omicron_hit_rate: number;
    non_conserved_sites_omicron_hit_rate: number;
    conserved_mean_post_cutoff_gisaid: number;
    non_conserved_mean_post_cutoff_gisaid: number;
  };
}

export interface ThreeDmolResidue {
  site: number;
  wt: string;
  domain: string;
  chain: string;
  escape_score: number;
  conservation_score: number;
  vulnerability_score: number;
  is_ace2_contact: boolean;
  ab_footprint_count: number;
  is_user_mutated: boolean;
  user_mutation: string | null;
  color_escape: string;
  color_vulnerability: string;
}

export interface ThreeDmolHeatmapResponse {
  pdb_id: string;
  pdb_url: string;
  target_chain: string;
  residue_count: number;
  user_mutated_sites: number[];
  legend: {
    escape_scale: Record<string, string>;
    vulnerability_scale: Record<string, string>;
  };
  residues: ThreeDmolResidue[];
}

export interface FastaJobResponse {
  job_id: string;
  user_id?: string | null;
  filename: string;
  storage_path: string;
  fasta_sha256: string;
  lead_isolate_id: string;
  summary: {
    total_records: number;
    threats: number;
    neutral_decoys: number;
    non_viable: number;
    unmatched: number;
  };
  sequences: SequenceAnalysisResult[];
  live_organ_simulation: SimulationPayload;
  conserved_vulnerabilities: VulnerabilityResponse;
  protein_3dmol_heatmap: ThreeDmolHeatmapResponse;
}

export interface FastaJobSummary {
  id: string;
  user_id?: string | null;
  filename: string;
  storage_path: string;
  fasta_sha256: string;
  record_count: number;
  threat_count: number;
  decoy_count: number;
  non_viable_count: number;
  status: string;
  created_at: string;
}

export interface SimulationRequestPayload {
  pathogen_profile: PathogenProfile;
  receptor_affinity: number;
  furin_cleavage_factor: number;
  neutralization_rate: number;
  antibody_escape: number;
  viability_factor: number;
  base_replication_rate?: number;
  base_infection_rate?: number;
  immune_onset_hours?: number;
  systemic_transfer_scale?: number;
  initial_nasal_load?: number;
  horizon_hours: number;
  include_wildtype_comparison?: boolean;
  job_id?: string | null;
}

export interface SimulationRunRecord {
  id: string;
  job_id: string | null;
  pathogen_profile: string;
  parameters: Record<string, unknown>;
  dominant_organ: string;
  total_systemic_auc: number;
  organ_metrics: Record<string, OrganMetric>;
  created_at: string;
}

export interface EvaluationMetricsResponse {
  generated_at_utc: string;
  temporal_cutoff_date: string;
  esm2_model: string;
  feature_count: number;
  leakage_audits: {
    voc_temporal_holdout: {
      passed: boolean;
      train_count: number;
      holdout_count: number;
      overlap_count: number;
      forbidden_features_found: string[];
      train_keys_sha256: string;
      holdout_keys_sha256: string;
      checks: { check: string; passed: boolean; detail: string }[];
    };
    dms_unseen_sites_holdout: {
      passed: boolean;
      train_count: number;
      holdout_count: number;
      overlap_count: number;
    };
  };
  benchmarks: {
    temporal_future_voc_holdout: {
      n_samples: number;
      n_positives: number;
      n_negatives: number;
      auroc: number;
      auprc: number;
      recall_at_0_5: number;
      precision_at_0_5: number;
      f1_at_0_5: number;
      recall_at_top_15pct: number;
      random_baseline: {
        auroc_mean: number;
        auroc_std: number;
        auprc_baseline: number;
        recall_at_top_k_mean: number;
      };
      auroc_gain_over_random: number;
      recall_gain_over_random: number;
    };
    post_cutoff_dms_escape_holdout: {
      n_samples: number;
      auroc: number;
      auprc: number;
      recall_at_0_5: number;
      f1_at_0_5: number;
      recall_at_top_15pct: number;
      random_baseline: { auroc_mean: number; auprc_baseline: number; recall_at_top_k_mean: number };
      auroc_gain_over_random: number;
      recall_gain_over_random: number;
    };
    starr2020_biophysical_holdout: {
      n_sites_holdout: number;
      viability_pearson_r: number;
      viability_spearman_rho: number;
      viable_vs_lethal_auroc: number;
      ace2_bind_pearson_r: number;
      ace2_bind_spearman_rho: number;
    };
    bacterial_ndaro_amr_holdout: {
      train_samples: number;
      holdout_samples: number;
      protein_group_holdout_metrics: {
        n_samples: number;
        auroc: number;
        recall_at_top_15pct: number;
        random_baseline: { auroc_mean: number; recall_at_top_k_mean: number };
        auroc_gain_over_random: number;
        recall_gain_over_random: number;
      };
    };
  };
  top_feature_importances: { feature: string; importance: number }[];
  biontech_voc_neutralization_evidence: Record<string, unknown>[];
}

export interface BioNeMoStatusResponse {
  available: boolean;
  docking_enabled: boolean;
  genmol_enabled: boolean;
  health_base_url: string;
  timeout_seconds: number;
  max_poses: number;
  ligand_presets: Record<string, string>;
  supported_pdb_targets: string[];
}

export interface DiffDockPose {
  rank: number;
  pose_index: number;
  confidence: number | null;
  ligand_sdf: string;
}

export interface DiffDockResponse {
  target: {
    pdb_id: string;
    chain: string;
    site_start: number | null;
    site_end: number | null;
    atom_lines_sent: number;
  };
  ligand: { label: string; file_type: string };
  model: string;
  status: string;
  details: string;
  pose_count: number;
  best_confidence: number | null;
  poses: DiffDockPose[];
}

export interface GenMolResponse {
  model: string;
  status: string;
  scoring: string;
  molecule_count: number;
  molecules: { smiles: string; score: number | null }[];
}

export type ChatReactionKey = 'verify' | 'flag' | 'insight' | 'ack';

export interface AblyStatusResponse {
  enabled: boolean;
  channel_prefix: string;
  key_id: string | null;
  token_ttl_seconds: number;
  auth_required: boolean;
}

export interface ChatAttachment {
  kind: 'fasta_job' | 'simulation_run' | 'pdb_target' | 'mutation';
  ref_id: string;
  title: string;
  subtitle?: string | null;
  metrics?: Record<string, unknown>;
  route?: string | null;
}

export interface ChatMessage {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  sender_org: string | null;
  verified_auth: boolean;
  content: string;
  message_type: 'text' | 'finding' | 'system';
  attachment: ChatAttachment | null;
  reply_to_id: string | null;
  reactions: Partial<Record<ChatReactionKey, string[]>>;
  created_at: string;
}

export interface ChatRoom {
  id: string;
  name: string;
  topic: string;
  description: string;
  created_by: string;
  created_at: string;
  ably_channel: string;
  message_count?: number;
  last_message_at?: string | null;
  last_sender_name?: string | null;
  last_message_preview?: string | null;
}

export interface ChatOnlineMember {
  clientId: string;
  name: string;
  role: string;
  org?: string | null;
  verified?: boolean;
}
