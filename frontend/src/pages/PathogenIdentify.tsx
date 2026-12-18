import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Microscope, RotateCcw, Search } from 'lucide-react';
import { PathogenHistoryCard } from '@/components/BackendPanels';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Spinner } from '@/components/ui';
import {
  fetchPathogenReference,
  identifyNewPathogen,
  type NewPathogenInput,
  type PathogenHistoryEntry,
  type PathogenReferenceResponse,
  type PredictedOrgan,
} from '@/lib/api';
import { useOpasStore } from '@/store/useOpasStore';

/**
 * Register a newly encountered pathogen, match it against the documented
 * reference catalogue, and carry the closest matches' known organ-targeting
 * profiles across as a first prediction for the new one.
 *
 * Confidence here is deliberately two-sided: how well the traits agree, and
 * how much of the trait space the researcher was able to fill in. A perfect
 * agreement over two fields is not the same finding as one over twelve, and
 * the form says so as you type.
 */

type FormState = Record<string, string>;

const TEXT_FIELDS: Array<{ key: keyof NewPathogenInput; label: string; hint?: string; placeholder?: string }> = [
  { key: 'name', label: 'Working name or isolate label', placeholder: 'e.g. Isolate VY-2026-01' },
  { key: 'family', label: 'Taxonomic family', placeholder: 'e.g. Paramyxoviridae' },
  { key: 'primary_receptor', label: 'Host entry receptor', hint: 'Gene symbol, e.g. ACE2, EFNB2, DPP4', placeholder: 'e.g. ACE2' },
];

const NUMERIC_FIELDS: Array<{ key: keyof NewPathogenInput; label: string; hint?: string; step?: string }> = [
  { key: 'genome_length_kb', label: 'Genome length (kb)', step: '0.1' },
  { key: 'r0', label: 'Basic reproduction number (R₀)', step: '0.1' },
  { key: 'incubation_days', label: 'Incubation period (days)', step: '0.5' },
  { key: 'case_fatality_pct', label: 'Case fatality rate (%)', step: '0.1' },
];

const SELECT_FIELDS: Array<{ key: keyof NewPathogenInput; label: string; vocab: string }> = [
  { key: 'genome_type', label: 'Genome type', vocab: 'genome_type' },
  { key: 'envelope', label: 'Envelope', vocab: 'envelope' },
  { key: 'replication_site', label: 'Replication site', vocab: 'replication_site' },
  { key: 'entry_route', label: 'Entry route', vocab: 'entry_route' },
  { key: 'transmission_mode', label: 'Transmission mode', vocab: 'transmission_mode' },
  { key: 'host_reservoir', label: 'Host reservoir', vocab: 'host_reservoir' },
];

/** Traits that carry weight in the score; `name` is a label, not evidence. */
const SCORED_KEYS = [
  ...TEXT_FIELDS.filter((f) => f.key !== 'name').map((f) => f.key),
  ...NUMERIC_FIELDS.map((f) => f.key),
  ...SELECT_FIELDS.map((f) => f.key),
] as Array<keyof NewPathogenInput>;

function toneForConfidence(c: number): 'green' | 'amber' | 'red' {
  if (c >= 0.7) return 'green';
  if (c >= 0.35) return 'amber';
  return 'red';
}

function severityTone(s: string): 'red' | 'amber' | 'gray' {
  if (s === 'severe' || s === 'high') return 'red';
  if (s === 'moderate') return 'amber';
  return 'gray';
}

function TraitLabel({ trait }: { trait: string }) {
  return <span className="capitalize">{trait.replace(/_/g, ' ')}</span>;
}

function OrganRow({ organ }: { organ: PredictedOrgan }) {
  const pct = Math.round(organ.predicted_tropism * 100);
  return (
    <li className="rounded-2xl border border-black/[0.05] bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-ink">{organ.label}</span>
          <Badge tone={severityTone(organ.severity)}>{organ.severity}</Badge>
          {organ.simulatable && <Badge tone="blue">simulatable in OPaS</Badge>}
        </div>
        <span className="font-mono text-sm font-semibold text-ink">{pct}%</span>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06]">
        <div
          className="h-full rounded-full bg-brand-600"
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>

      <ul className="mt-2 space-y-1">
        {organ.damage_mechanisms.map((d) => (
          <li key={`${d.pathogen}-${d.mechanism}`} className="text-xs text-ink-soft">
            <span className="font-medium text-ink">{d.pathogen}:</span> {d.mechanism}
          </li>
        ))}
      </ul>
    </li>
  );
}

export default function PathogenIdentify() {
  const {
    backendOnline,
    pathogenIdentifyForm: form,
    pathogenIdentifyResult: result,
    setPathogenIdentifyField,
    setPathogenIdentifyResult,
    loadPathogenIdentifyEntry,
    resetPathogenIdentify,
  } = useOpasStore();

  const [reference, setReference] = useState<PathogenReferenceResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    fetchPathogenReference()
      .then((r) => {
        if (cancelled) return;
        setReference(r);
        setCatalogState('ready');
      })
      .catch(() => {
        if (!cancelled) setCatalogState('failed');
      });
    return () => {
      cancelled = true;
    };
    // Run once: the catalogue is static, and keying this on the store's
    // backendOnline would re-fetch every time the health poll flips.
  }, []);

  const reachable = catalogState === 'ready';

  const filledCount = useMemo(
    () => SCORED_KEYS.filter((k) => (form[k] ?? '').trim() !== '').length,
    [form],
  );

  /** The share of scoring weight the entered traits cover, from the backend's own weights. */
  const weightCovered = useMemo(() => {
    const weights = reference?.trait_weights;
    if (!weights) return null;
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (total <= 0) return null;
    const got = SCORED_KEYS.filter((k) => (form[k] ?? '').trim() !== '').reduce(
      (sum, k) => sum + (weights[k as string] ?? 0),
      0,
    );
    return got / total;
  }, [form, reference]);

  function setField(key: string, value: string) {
    setPathogenIdentifyField(key, value);
  }

  function reset() {
    resetPathogenIdentify();
    setError(null);
  }

  function loadHistoryRun(entry: PathogenHistoryEntry) {
    if (!entry.result) return;
    const nextForm: FormState = {};
    for (const [k, v] of Object.entries(entry.input ?? {})) {
      if (v !== null && v !== undefined) nextForm[k] = String(v);
    }
    loadPathogenIdentifyEntry(nextForm, {
      ...entry.result,
      identification_id: entry.result.identification_id ?? entry.id,
    });
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: NewPathogenInput = {};
      for (const [key, raw] of Object.entries(form)) {
        const value = raw.trim();
        if (!value) continue;
        if (NUMERIC_FIELDS.some((f) => f.key === key)) {
          const n = Number(value);
          if (Number.isFinite(n)) (payload as Record<string, unknown>)[key] = n;
        } else {
          (payload as Record<string, unknown>)[key] = value;
        }
      }
      setPathogenIdentifyResult(await identifyNewPathogen(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The comparison did not complete.');
    } finally {
      setBusy(false);
    }
  }

  const vocab = reference?.trait_vocabulary ?? {};
  const best = result?.matches?.[0];

  return (
    <>
      <PageHeader
        title="New Pathogen Identification"
        subtitle={
          reference
            ? `Describe a newly encountered pathogen and compare it against ${reference.count} documented reference pathogens to predict the organs it may target.`
            : 'Describe a newly encountered pathogen and compare it against the documented reference catalogue.'
        }
        actions={
          <Button variant="outline" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={reset}>
            Clear form
          </Button>
        }
      />

      {catalogState === 'failed' && (
        <Card className="mt-5">
          <p className="py-6 text-center text-sm text-ink-soft">
            Pathogen matching runs on the backend, which is unreachable right now.
          </p>
        </Card>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* ------------------------------------------------ input form ---- */}
        <Card
          title="Pathogen Parameters"
          actions={
            <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              {filledCount}/{SCORED_KEYS.length} filled
            </span>
          }
        >
          <p className="mb-3 text-xs text-ink-soft">
            Fill in whatever you have. Every field is optional, and only what you enter is
            scored — but the fewer you give, the lower the confidence the match can earn.
          </p>

          {weightCovered !== null && (
            <div className="mb-4 rounded-xl bg-surface px-3 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-soft">Scoring weight covered</span>
                <span className="font-mono font-semibold text-ink">
                  {Math.round(weightCovered * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06]">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all"
                  style={{ width: `${Math.round(weightCovered * 100)}%` }}
                />
              </div>
            </div>
          )}

          <form onSubmit={submit} className="space-y-3">
            {TEXT_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <Input
                  value={form[f.key] ?? ''}
                  placeholder={f.placeholder}
                  onChange={(e) => setField(f.key, e.target.value)}
                />
              </Field>
            ))}

            <div className="grid grid-cols-2 gap-3">
              {SELECT_FIELDS.map((f) => (
                <Field key={f.key} label={f.label}>
                  <Select value={form[f.key] ?? ''} onChange={(e) => setField(f.key, e.target.value)}>
                    <option value="">Not known</option>
                    {(vocab[f.vocab] ?? []).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {NUMERIC_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  <Input
                    type="number"
                    step={f.step}
                    min="0"
                    value={form[f.key] ?? ''}
                    onChange={(e) => setField(f.key, e.target.value)}
                  />
                </Field>
              ))}
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={!reachable || busy || filledCount === 0}
              icon={<Search className="h-4 w-4" />}
            >
              {busy ? 'Comparing…' : 'Compare with documented pathogens'}
            </Button>

            {filledCount === 0 && (
              <p className="text-center text-xs text-ink-soft">
                Enter at least one characteristic to run a comparison.
              </p>
            )}
          </form>
        </Card>

        {/* --------------------------------------------------- results ---- */}
        <div className="space-y-5">
          {error && (
            <Card>
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
            </Card>
          )}

          {busy && (
            <Card>
              <Spinner className="py-12" label="Comparing against the reference catalogue…" />
            </Card>
          )}

          {!busy && !result && !error && (
            <Card title="Closest Documented Match">
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <Microscope className="h-8 w-8 text-ink-soft/50" />
                <p className="text-sm text-ink-soft">
                  Enter the pathogen's characteristics and run the comparison to see its
                  closest documented matches and predicted organ targets.
                </p>
              </div>
            </Card>
          )}

          {result && result.status === 'insufficient_input' && (
            <Card title="Closest Documented Match">
              <p className="py-8 text-center text-sm text-ink-soft">{result.message}</p>
            </Card>
          )}

          {result && result.status !== 'insufficient_input' && (
            <>
              <Card
                title="Closest Documented Match"
                actions={
                  <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                    {Math.round(result.trait_coverage * 100)}% trait coverage
                  </span>
                }
              >
                {result.status === 'no_confident_match' && (
                  <div className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-3 py-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <p className="text-sm text-amber-800">{result.message}</p>
                  </div>
                )}

                {best && (
                  <div className="mb-4 rounded-2xl border border-black/[0.06] bg-surface p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="text-lg font-semibold text-ink">{best.name}</p>
                        <p className="text-xs text-ink-soft">{best.family}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-2xl font-semibold text-brand-600">
                          {Math.round(best.confidence * 100)}%
                        </p>
                        <p className="text-[11px] uppercase tracking-wide text-ink-soft">
                          confidence
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-ink-soft">
                      Trait agreement {Math.round(best.similarity * 100)}%, over{' '}
                      {Math.round(best.trait_coverage * 100)}% of the scoring weight.
                      Confidence combines the two, so a strong agreement on thin input stays
                      modest.
                    </p>
                    {best.source && (
                      <p className="mt-2 border-t border-black/[0.06] pt-2 text-[11px] text-ink-soft">
                        Reference profile: {best.source}
                      </p>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="text-left text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4 font-semibold">Documented pathogen</th>
                        <th className="py-2 pr-4 font-semibold">Family</th>
                        <th className="py-2 pr-4 font-semibold">Agreement</th>
                        <th className="py-2 pr-4 font-semibold">Confidence</th>
                        <th className="py-2 pr-4 font-semibold">Differs on</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.matches.map((m, i) => (
                        <tr key={m.id} className={i === 0 ? 'bg-brand-50/40' : undefined}>
                          <td className="py-2.5 pr-4 font-medium text-ink">{m.name}</td>
                          <td className="py-2.5 pr-4 text-xs text-ink-soft">{m.family}</td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink-soft">
                            {Math.round(m.similarity * 100)}%
                          </td>
                          <td className="py-2.5 pr-4">
                            <Badge tone={toneForConfidence(m.confidence)}>
                              {Math.round(m.confidence * 100)}%
                            </Badge>
                          </td>
                          <td className="max-w-[260px] py-2.5 pr-4 text-xs text-ink-soft">
                            {m.differing_traits.length === 0
                              ? '—'
                              : m.differing_traits.map((d, j) => (
                                  <span key={d.trait}>
                                    {j > 0 && ', '}
                                    <TraitLabel trait={d.trait} />
                                  </span>
                                ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {result.organ_prediction.length > 0 && (
                <Card
                  title="Predicted Organ Targets & Damage"
                  actions={
                    result.prediction_basis?.length ? (
                      <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                        from {result.prediction_basis.length} matches
                      </span>
                    ) : null
                  }
                >
                  <p className="mb-3 text-xs text-ink-soft">{result.message}</p>
                  <ul className="space-y-2.5">
                    {result.organ_prediction.map((o) => (
                      <OrganRow key={o.organ} organ={o} />
                    ))}
                  </ul>
                  <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {result.disclaimer}
                  </p>
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      <div className="mt-5">
        <PathogenHistoryCard
          backendOnline={backendOnline}
          refreshKey={result?.identification_id}
          activeId={result?.identification_id}
          onSelect={loadHistoryRun}
        />
      </div>
    </>
  );
}
