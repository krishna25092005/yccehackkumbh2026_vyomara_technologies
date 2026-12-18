import { useState } from 'react';
import { Card } from '@/components/ui';
import {
  fetchBackendWhatIf,
  type BackendWhatIfParams,
  type BackendWhatIfScenario,
} from '@/lib/api';

/**
 * Runs the current settings against three counterfactuals in a single backend
 * call, so every scenario shares one integrator, time grid and parameter set.
 * Solving them separately in the browser would make the comparison a little
 * dishonest, since each run would differ in more than the one axis named.
 */

const ORGANS = ['nasal', 'lung', 'gut', 'cns', 'liver'] as const;

function variants(current: BackendWhatIfParams): Array<{ name: string; params: BackendWhatIfParams }> {
  return [
    { name: 'Current settings', params: current },
    {
      name: 'Full neutralization',
      params: { ...current, neutralization_rate: 1.0, antibody_escape: 0.05 },
    },
    {
      name: 'Immune naive',
      params: { ...current, neutralization_rate: 0.1, antibody_escape: 0.9 },
    },
    {
      name: 'High affinity entry',
      params: { ...current, receptor_affinity: Math.min(current.receptor_affinity * 1.6, 3) },
    },
  ];
}

export function WhatIfPanel({
  backendOnline,
  current,
}: {
  backendOnline: boolean;
  current: BackendWhatIfParams;
}) {
  const [rows, setRows] = useState<BackendWhatIfScenario[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchBackendWhatIf(variants(current));
      setRows(res.scenarios ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The scenario run did not complete.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="What-If Scenario Comparison"
      actions={
        <button
          type="button"
          onClick={() => void run()}
          disabled={!backendOnline || busy}
          className="rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy ? 'Solving…' : 'Run scenarios'}
        </button>
      }
    >
      <p className="mb-3 text-xs text-ink-soft">
        Your current parameters against three counterfactuals, all integrated together by the
        backend so only the named axis differs.
      </p>

      {!backendOnline && (
        <p className="py-6 text-center text-sm text-ink-soft">
          Scenario comparison needs the backend; it is unreachable right now.
        </p>
      )}

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}

      {backendOnline && !rows && !error && !busy && (
        <p className="py-6 text-center text-sm text-ink-soft">
          Run the scenarios to compare peak organ load side by side.
        </p>
      )}

      {rows && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-semibold">Scenario</th>
                {ORGANS.map((o) => (
                  <th key={o} className="py-2 pr-4 font-semibold capitalize">
                    {o}
                  </th>
                ))}
                <th className="py-2 pr-4 font-semibold">Systemic AUC</th>
                <th className="py-2 pr-4 font-semibold">Dominant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s, i) => (
                <tr key={s.name} className={i === 0 ? 'bg-brand-50/40' : undefined}>
                  <td className="py-2.5 pr-4 font-medium text-ink">{s.name}</td>
                  {ORGANS.map((o) => (
                    <td key={o} className="py-2.5 pr-4 font-mono text-xs text-ink-soft">
                      {s.simulation.organ_metrics[o]?.peak_load?.toFixed(3) ?? '—'}
                    </td>
                  ))}
                  <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-ink">
                    {s.simulation.total_systemic_auc?.toFixed(1) ?? '—'}
                  </td>
                  <td className="py-2.5 pr-4 text-xs capitalize text-ink-soft">
                    {s.simulation.dominant_organ ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-ink-soft">
            Peak pathogen load per organ, normalised. The highlighted row is your current setting.
          </p>
        </div>
      )}
    </Card>
  );
}
