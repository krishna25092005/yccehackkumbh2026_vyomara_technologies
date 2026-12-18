import { useEffect, useState } from 'react';
import { Card } from '@/components/ui';
import {
  fetchBackendAnalysisJobs,
  fetchBackendAuditLogs,
  fetchBackendDatasets,
  fetchPathogenHistory,
  fetchSimulationRuns,
  type BackendAnalysisJob,
  type BackendAuditLog,
  type BackendDataset,
  type PathogenHistoryEntry,
  type SavedSimulationRun,
} from '@/lib/api';

/**
 * Panels backed entirely by the backend's own persistence. Unlike the
 * reference tables elsewhere in the app there is no bundled stand-in for
 * these: if the backend is unreachable there is genuinely no history, audit
 * trail or dataset registry to show, and saying so is more honest than
 * inventing rows.
 */

function useBackendList<T>(
  enabled: boolean,
  load: () => Promise<T[]>,
  refreshKey?: string | number | null,
): { rows: T[] | null; failed: boolean } {
  const [rows, setRows] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    load()
      .then((r) => {
        if (!cancelled) {
          setFailed(false);
          setRows(r);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // `load` is redefined on every render by the callers, so keying the effect
    // on it would refetch forever; `enabled` is what actually gates this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, refreshKey]);

  return { rows, failed };
}

function Empty({ failed, what }: { failed: boolean; what: string }) {
  return (
    <p className="py-6 text-center text-sm text-ink-soft">
      {failed ? `Could not reach the backend for ${what}.` : `No ${what} recorded yet.`}
    </p>
  );
}

function Pending() {
  return <p className="py-6 text-center text-sm text-ink-soft">Loading…</p>;
}

function shortTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const TH = 'py-2 pr-4 font-semibold';
const TD = 'py-2.5 pr-4 align-top';

// ---------------------------------------------------------------------------

/** Every FASTA submission the backend has processed and stored. */
export function AnalysisHistoryCard({
  backendOnline,
  refreshKey,
}: {
  backendOnline: boolean;
  /** Change this when a new analysis lands, to pull the list again. */
  refreshKey?: string | number | null;
}) {
  const { rows, failed } = useBackendList<BackendAnalysisJob>(
    backendOnline,
    () => fetchBackendAnalysisJobs(15).then((r) => r.jobs ?? []),
    refreshKey,
  );

  return (
    <Card
      title="Analysis History"
      actions={
        rows?.length ? (
          <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
            Latest {rows.length}
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-xs text-ink-soft">
        Submissions persisted by the backend, with the threat/decoy split it scored for each.
      </p>
      {!backendOnline || failed ? (
        <Empty failed what="analysis history" />
      ) : rows === null ? (
        <Pending />
      ) : rows.length === 0 ? (
        <Empty failed={false} what="analyses" />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className={TH}>Filename</th>
                <th className={TH}>Records</th>
                <th className={TH}>Threat</th>
                <th className={TH}>Decoy</th>
                <th className={TH}>Non-viable</th>
                <th className={TH}>Status</th>
                <th className={TH}>Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((j) => (
                <tr key={j.id}>
                  <td className={`${TD} max-w-[220px] truncate font-medium text-ink`} title={j.filename}>
                    {j.filename}
                  </td>
                  <td className={`${TD} font-mono text-xs text-ink-soft`}>{j.record_count}</td>
                  <td className={`${TD} font-semibold text-rose-600`}>{j.threat_count}</td>
                  <td className={`${TD} font-semibold text-emerald-700`}>{j.decoy_count}</td>
                  <td className={`${TD} font-mono text-xs text-ink-soft`}>{j.non_viable_count}</td>
                  <td className={TD}>
                    <span
                      className={
                        j.status === 'completed'
                          ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700'
                          : 'rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700'
                      }
                    >
                      {j.status}
                    </span>
                  </td>
                  <td className={`${TD} whitespace-nowrap text-xs text-ink-soft`}>
                    {shortTime(j.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** The backend's own event log: what ran, who asked for it, and when. */
export function AuditTrailCard({ backendOnline }: { backendOnline: boolean }) {
  const { rows, failed } = useBackendList<BackendAuditLog>(backendOnline, () =>
    fetchBackendAuditLogs(20).then((r) => r.logs ?? []),
  );

  return (
    <Card title="Backend Audit Trail">
      <p className="mb-3 text-xs text-ink-soft">
        Recorded server-side as each analysis, ingest and model call completes.
      </p>
      {!backendOnline || failed ? (
        <Empty failed what="the audit trail" />
      ) : rows === null ? (
        <Pending />
      ) : rows.length === 0 ? (
        <Empty failed={false} what="audit events" />
      ) : (
        <ul className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
          {rows.map((log) => (
            <li
              key={log.id}
              className="rounded-xl border border-black/[0.05] bg-surface px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-ink">{log.event_type}</span>
                <span className="text-[11px] text-ink-soft">{shortTime(log.created_at)}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                actor: <span className="font-mono">{log.actor}</span>
                {log.detail && Object.keys(log.detail).length > 0 && (
                  <>
                    {' · '}
                    {Object.entries(log.detail)
                      .filter(([, v]) => v === null || typeof v !== 'object' || Array.isArray(v))
                      .slice(0, 4)
                      .map(([k, v]) => `${k}=${Array.isArray(v) ? v.length : String(v)}`)
                      .join(', ')}
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** The curated datasets the models were trained and evaluated on. */
export function DatasetProvenanceCard({ backendOnline }: { backendOnline: boolean }) {
  const { rows, failed } = useBackendList<BackendDataset>(backendOnline, () =>
    fetchBackendDatasets().then((r) => r.datasets ?? []),
  );

  return (
    <Card
      title="Dataset Provenance"
      actions={
        rows?.length ? (
          <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
            {rows.length} registered
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-xs text-ink-soft">
        Every source the models were built from, with the temporal cutoff each was clipped to.
      </p>
      {!backendOnline || failed ? (
        <Empty failed what="the dataset registry" />
      ) : rows === null ? (
        <Pending />
      ) : rows.length === 0 ? (
        <Empty failed={false} what="datasets" />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs uppercase text-slate-500">
              <tr>
                <th className={TH}>Dataset</th>
                <th className={TH}>Version</th>
                <th className={TH}>Cutoff</th>
                <th className={TH}>Rows</th>
                <th className={TH}>Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className={`${TD} font-medium text-ink`}>{d.name}</td>
                  <td className={`${TD} font-mono text-xs text-ink-soft`}>{d.version ?? '—'}</td>
                  <td className={`${TD} whitespace-nowrap font-mono text-xs text-ink-soft`}>
                    {d.temporal_cutoff_date ?? '—'}
                  </td>
                  <td className={`${TD} font-mono text-xs text-ink-soft`}>
                    {d.row_count?.toLocaleString() ?? '—'}
                  </td>
                  <td className={TD}>
                    <a
                      href={d.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-brand-600 hover:underline"
                    >
                      open
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** Saved New Pathogen Identification runs persisted by the backend. */
export function PathogenHistoryCard({
  backendOnline,
  refreshKey,
  activeId,
  onSelect,
}: {
  backendOnline: boolean;
  refreshKey?: string | number | null;
  activeId?: string | null;
  onSelect: (entry: PathogenHistoryEntry) => void;
}) {
  const { rows, failed } = useBackendList<PathogenHistoryEntry>(
    backendOnline,
    () => fetchPathogenHistory(20).then((r) => r.runs ?? []),
    refreshKey,
  );

  return (
    <Card
      title="Identification History"
      actions={
        rows?.length ? (
          <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
            Latest {rows.length}
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-xs text-ink-soft">
        Saved pathogen comparisons persisted by the backend. Select any saved entry to reload its traits and organ prediction.
      </p>
      {!backendOnline || failed ? (
        <Empty failed what="identification history" />
      ) : rows === null ? (
        <Pending />
      ) : rows.length === 0 ? (
        <Empty failed={false} what="identifications" />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className={TH}>Isolate / Query</th>
                <th className={TH}>Top Match</th>
                <th className={TH}>Confidence</th>
                <th className={TH}>Traits</th>
                <th className={TH}>Status</th>
                <th className={TH}>Recorded</th>
                <th className={TH}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((run) => {
                const restorable = Boolean(run.result);
                const selected = activeId === run.id;
                return (
                  <tr key={run.id} className={selected ? 'bg-brand-50/40' : undefined}>
                    <td className={`${TD} max-w-[200px] truncate font-medium text-ink`} title={run.query_name ?? undefined}>
                      {run.query_name?.trim() || 'Unnamed isolate'}
                    </td>
                    <td className={`${TD} font-medium text-ink`}>
                      {run.top_match ?? 'No confident match'}
                    </td>
                    <td className={`${TD} font-mono text-xs text-ink-soft`}>
                      {typeof run.top_confidence === 'number'
                        ? `${Math.round(run.top_confidence * 100)}%`
                        : '—'}
                    </td>
                    <td className={`${TD} font-mono text-xs text-ink-soft`}>
                      {run.traits_supplied.length}
                    </td>
                    <td className={TD}>
                      <span
                        className={
                          run.status === 'ok'
                            ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700'
                            : 'rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800'
                        }
                      >
                        {run.status ?? 'recorded'}
                      </span>
                    </td>
                    <td className={`${TD} whitespace-nowrap text-xs text-ink-soft`}>
                      {shortTime(run.created_at)}
                    </td>
                    <td className={TD}>
                      {restorable ? (
                        <button
                          type="button"
                          onClick={() => onSelect(run)}
                          className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                        >
                          {selected ? 'Loaded' : 'Open'}
                        </button>
                      ) : (
                        <span className="text-xs text-ink-soft">Summary only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

function formatSimulationParams(params: Record<string, number | string>): string {
  const parts: string[] = [];
  if (typeof params.receptor_affinity === 'number') parts.push(`Kd ${params.receptor_affinity.toFixed(2)}x`);
  if (typeof params.neutralization_rate === 'number') parts.push(`Neut ${params.neutralization_rate.toFixed(2)}`);
  if (typeof params.antibody_escape === 'number') parts.push(`Esc ${Math.round(params.antibody_escape * 100)}%`);
  if (typeof params.viability_factor === 'number') parts.push(`Viab ${Math.round(params.viability_factor * 100)}%`);
  return parts.join(' · ') || 'Default params';
}

/** Saved coupled 5-organ ODE simulation runs persisted by the backend. */
export function SimulationHistoryCard({
  backendOnline,
  refreshKey,
  activeId,
  onSelect,
}: {
  backendOnline: boolean;
  refreshKey?: string | number | null;
  activeId?: string | null;
  onSelect?: (run: SavedSimulationRun) => void;
}) {
  const { rows, failed } = useBackendList<SavedSimulationRun>(
    backendOnline,
    () => fetchSimulationRuns(15).then((r) => r.runs ?? []),
    refreshKey,
  );

  return (
    <Card
      title="Simulation History"
      actions={
        rows?.length ? (
          <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
            Latest {rows.length}
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-xs text-ink-soft">
        Coupled 5-organ ODE runs persisted by the backend. Load any saved run to restore its parameters in the Simulation Lab.
      </p>
      {!backendOnline || failed ? (
        <Empty failed what="simulation history" />
      ) : rows === null ? (
        <Pending />
      ) : rows.length === 0 ? (
        <Empty failed={false} what="simulation runs" />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className={TH}>Profile</th>
                <th className={TH}>Parameters</th>
                <th className={TH}>Dominant</th>
                <th className={TH}>Peak Load</th>
                <th className={TH}>Systemic AUC</th>
                <th className={TH}>Recorded</th>
                {onSelect && <th className={TH}>Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((run) => {
                const selected = activeId === run.id;
                const dominantPeak = run.organ_metrics?.[run.dominant_organ]?.peak_load;
                return (
                  <tr key={run.id} className={selected ? 'bg-brand-50/40' : undefined}>
                    <td className={`${TD} font-medium text-ink capitalize whitespace-nowrap`}>
                      {run.pathogen_profile.replace(/_/g, ' ')}
                    </td>
                    <td className={`${TD} font-mono text-xs text-ink-soft whitespace-nowrap`}>
                      {formatSimulationParams(run.parameters ?? {})}
                    </td>
                    <td className={`${TD} capitalize font-medium text-ink whitespace-nowrap`}>
                      {run.dominant_organ}
                    </td>
                    <td className={`${TD} font-mono text-xs text-ink-soft whitespace-nowrap`}>
                      {typeof dominantPeak === 'number' ? dominantPeak.toFixed(3) : '—'}
                    </td>
                    <td className={`${TD} font-mono text-xs font-semibold text-ink whitespace-nowrap`}>
                      {typeof run.total_systemic_auc === 'number' ? run.total_systemic_auc.toFixed(1) : '—'}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-xs text-ink-soft`}>
                      {run.created_at ? shortTime(run.created_at) : '—'}
                    </td>
                    {onSelect && (
                      <td className={TD}>
                        <button
                          type="button"
                          onClick={() => onSelect(run)}
                          className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                        >
                          {selected ? 'Loaded' : 'Open'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
