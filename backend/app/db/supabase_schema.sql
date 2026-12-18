-- =============================================================================
-- PATHOSCOPE (MED-02) Supabase PostgreSQL & Storage Schema
-- Run this in Supabase SQL Editor when connecting your Supabase project.
-- =============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    full_name text,
    organization text,
    role text default 'researcher',
    created_at timestamptz not null default now()
);

create table if not exists public.datasets (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    source_url text,
    version text,
    temporal_cutoff_date date,
    sha256 text,
    row_count integer,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.analysis_jobs (
    id text primary key,
    user_id uuid references public.profiles(id) on delete set null,
    filename text not null,
    storage_path text,
    fasta_sha256 text not null,
    record_count integer not null,
    threat_count integer not null,
    decoy_count integer not null,
    non_viable_count integer not null,
    status text not null default 'completed',
    results jsonb not null,
    created_at timestamptz not null default now()
);

create table if not exists public.sequence_metadata (
    id uuid primary key default gen_random_uuid(),
    job_id text not null references public.analysis_jobs(id) on delete cascade,
    record_id text not null,
    pathogen_match text not null,
    classification text not null,
    escape_risk double precision not null,
    viability_score double precision not null,
    receptor_affinity_multiplier double precision not null default 1.0,
    mutation_count integer not null default 0,
    seq_sha256 text not null,
    mutations jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.evidence_records (
    id uuid primary key default gen_random_uuid(),
    mutation text not null,
    site integer,
    domain text,
    evidence_source text not null,
    escape_score double precision,
    viability_score double precision,
    confidence text,
    publication_cutoff date,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.tissue_expression (
    id uuid primary key default gen_random_uuid(),
    organ text not null,
    gene_symbol text not null,
    ensembl_id text,
    hpa_consensus_mean_ntpm double precision,
    gtex_mean_ntpm double precision,
    hpa_ihc_max_score double precision,
    normalized_expression_index double precision not null,
    data_quality text,
    provenance text,
    unique (organ, gene_symbol)
);

create table if not exists public.simulation_runs (
    id text primary key,
    job_id text references public.analysis_jobs(id) on delete set null,
    pathogen_profile text not null,
    parameters jsonb not null,
    dominant_organ text not null,
    total_systemic_auc double precision not null,
    organ_metrics jsonb not null,
    created_at timestamptz not null default now()
);

create table if not exists public.evaluation_reports (
    id uuid primary key default gen_random_uuid(),
    temporal_cutoff_date date not null,
    esm2_model text not null,
    voc_holdout_auroc double precision not null,
    dms_holdout_auroc double precision not null,
    leakage_audit_passed boolean not null,
    metrics jsonb not null,
    report_markdown text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    event_type text not null,
    actor text not null default 'system',
    detail jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.chat_rooms (
    id text primary key,
    name text not null,
    topic text not null default '',
    description text not null default '',
    created_by text not null default 'system',
    created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
    id text primary key,
    room_id text not null references public.chat_rooms(id) on delete cascade,
    sender_id text not null,
    sender_name text not null,
    sender_role text not null default 'researcher',
    sender_org text,
    verified_auth boolean not null default false,
    content text not null,
    message_type text not null default 'text',
    attachment jsonb,
    reply_to_id text,
    reactions jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_room_created
    on public.chat_messages (room_id, created_at desc);

-- Storage bucket for uploaded FASTA files (run once in SQL Editor if not created via Dashboard)
insert into storage.buckets (id, name, public)
values ('pathoscope-fasta', 'pathoscope-fasta', false)
on conflict (id) do nothing;

-- =============================================================================
-- Privileges
-- The tables above are created but PostgREST still refuses every request with
-- 42501 "permission denied for table" until the API roles are granted access.
-- The backend talks to Supabase only with the secret / service_role key; the
-- frontend goes through the FastAPI layer, never straight to PostgREST, so
-- anon is deliberately given nothing.
-- =============================================================================

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
    grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
    grant usage, select on sequences to service_role;

-- Row Level Security: service_role bypasses RLS, so enabling it here closes the
-- tables to anon / authenticated without affecting the backend.
alter table public.profiles            enable row level security;
alter table public.datasets            enable row level security;
alter table public.analysis_jobs       enable row level security;
alter table public.sequence_metadata   enable row level security;
alter table public.evidence_records    enable row level security;
alter table public.tissue_expression   enable row level security;
alter table public.simulation_runs     enable row level security;
alter table public.evaluation_reports  enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.chat_rooms          enable row level security;
alter table public.chat_messages       enable row level security;
