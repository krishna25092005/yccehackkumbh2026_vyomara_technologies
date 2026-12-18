import { useEffect, useState } from 'react';
import { Card } from '@/components/ui';
import {
  fetchBackendAnalysisJobs,
  fetchBackendAuditLogs,
  fetchBackendDatasets,
  type BackendAnalysisJob,
  type BackendAuditLog,
  type BackendDataset,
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
        if (!cancelled) setRows(r);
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
                      .slice(0, 4)
                      .map(([k, v]) => `${k}=${String(v)}`)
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
