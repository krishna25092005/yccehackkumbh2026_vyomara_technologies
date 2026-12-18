import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { AccessibleChart } from '@/components/AccessibleChart';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TimeMachineMutation, TimeMachineReplay } from '@/lib/api';

const STEP_MS = 3600;

// The receptor-binding domain, as the training code defines it. Used only to say
// where a missed mutation sits, not to explain why it was missed.
const RBD_FIRST = 319;
const RBD_LAST = 541;

// Axis stretched near the top (square-root scale) so 28 mutations inside the top
// 10% do not pile into one pixel column. Tick labels carry the true percentages.
const AXIS_TICKS = [0.01, 0.05, 0.1, 0.2, 0.5, 1];
const axisPos = (fraction: number) => Math.sqrt(Math.min(Math.max(fraction, 0), 1)) * 100;

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function fmtTop(fraction: number): string {
  const pct = fraction * 100;
  if (pct < 0.1) return 'top <0.1%';
  return `top ${pct.toFixed(pct < 10 ? 1 : 0)}%`;
}

function tierOf(m: TimeMachineMutation): 'top10' | 'top20' | 'missed' {
  if (m.top_fraction <= 0.1) return 'top10';
  if (m.top_fraction <= 0.2) return 'top20';
  return 'missed';
}

const STEPS = [
  { title: 'Freeze the clock', short: 'Freeze' },
  { title: 'Omicron arrives', short: 'Omicron' },
  { title: 'Ask the frozen model', short: 'Ask' },
  { title: 'Check the answer', short: 'Verdict' },
] as const;

export function TimeMachine({ replay }: { replay: TimeMachineReplay }) {
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Flips one beat after the strip mounts, so the marks fade in instead of
  // appearing already drawn.
  const [shown, setShown] = useState(false);
  const askedTheModel = step >= 2;

  useEffect(() => {
    if (!askedTheModel) {
      setShown(false);
      return;
    }
    const t = window.setTimeout(() => setShown(true), 60);
    return () => window.clearTimeout(t);
  }, [askedTheModel]);

  useEffect(() => {
    if (!playing) return;
    if (step >= STEPS.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setStep((s) => s + 1), STEP_MS);
    return () => window.clearTimeout(t);
  }, [playing, step]);

  const { summary, omicron_mutations: mutations, unseen, frozen, timeline } = replay;
  const missed = useMemo(() => mutations.filter((m) => tierOf(m) === 'missed'), [mutations]);
  const mostCommonBefore = useMemo(
    () => [...mutations].sort((a, b) => b.pre_cutoff_count - a.pre_cutoff_count).slice(0, 3).map((m) => m.mutation),
    [mutations],
  );

  const table = useMemo(
    () => ({
      caption: `Where the frozen model ranked each ${timeline.variant} mutation among ${unseen.holdout_count.toLocaleString()} held-out mutations`,
      head: ['Mutation', 'Site', 'Rank', 'Position'],
      rows: mutations.map((m) => [m.mutation, m.site, m.rank, fmtTop(m.top_fraction)]),
    }),
    [mutations, timeline.variant, unseen.holdout_count],
  );

  const outsideRbd = missed.filter((m) => m.site < RBD_FIRST || m.site > RBD_LAST).length;
  const missedNote =
    missed.length === 0
      ? 'Every Omicron mutation ranked in the top 20%.'
      : `Not every mutation was caught: ${missed.length} ranked below the top 20% (${missed.map((m) => m.mutation).join(', ')}); ${
          outsideRbd === missed.length ? 'all of them' : `${outsideRbd} of them`
        } sit outside the receptor-binding domain (sites ${RBD_FIRST} to ${RBD_LAST}).`;

  const spoken = `${summary.within_top_10pct} of ${summary.omicron_count} ${timeline.variant} mutations landed in the top 10 percent of ${unseen.holdout_count.toLocaleString()} held-out mutations, where about ${summary.expected_by_chance_top_10pct} would by chance. ${summary.within_top_20pct} landed in the top 20 percent, against about ${summary.expected_by_chance_top_20pct} by chance. ${missed.length} ranked lower.`;

  const goTo = (i: number) => {
    setPlaying(false);
    setStep(Math.min(Math.max(i, 0), STEPS.length - 1));
  };

  return (
    <Card title="Time Machine: replaying the Omicron wave" className="lg:col-span-12">
      <p className="max-w-3xl text-sm text-ink-soft">
        Stop the clock before Omicron existed, give the model only what was known then, and ask it to rank what comes next.
        Then check its answer against what really happened.
      </p>

      <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap gap-1.5" aria-label="Replay steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-current={i === step ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition',
                  i === step ? 'bg-ink-black text-white' : i < step ? 'bg-brand-50 text-brand-700' : 'bg-surface text-ink-soft hover:text-ink',
                )}
              >
                <span className="font-mono text-[11px]">{i + 1}</span>
                {s.short}
              </button>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" aria-label="Previous step" disabled={step === 0} onClick={() => goTo(step - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="outline" aria-label="Next step" disabled={step === STEPS.length - 1} onClick={() => goTo(step + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          {playing ? (
            <Button size="sm" icon={<Pause className="h-3.5 w-3.5" />} onClick={() => setPlaying(false)}>
              Pause
            </Button>
          ) : step === STEPS.length - 1 ? (
            <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { setStep(0); setPlaying(!reduceMotion); }}>
              Replay
            </Button>
          ) : (
            <Button size="sm" icon={<Play className="h-3.5 w-3.5" />} onClick={() => setPlaying(true)}>
              {step === 0 ? 'Play replay' : 'Resume'}
            </Button>
          )}
        </div>
      </div>

      <div aria-live="polite" className="mt-4 min-h-[8.5rem] rounded-2xl bg-surface-2 p-4 sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-600">
          Step {step + 1} of {STEPS.length}
        </p>
        <h3 className="mt-0.5 text-lg font-semibold tracking-tight text-ink">{STEPS[step].title}</h3>

        {step === 0 && (
          <div className="mt-2 space-y-3">
            <p className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{fmtDate(replay.cutoff_date)}</p>
            <p className="max-w-2xl text-sm text-ink-soft">
              The model is trained on <strong className="text-ink">{frozen.train_count.toLocaleString()}</strong> mutations. Its
              labels come only from evidence dated before the cutoff, no post-cutoff feature is used, and the audit confirms that not
              one training mutation appears in the test set.
            </p>
            <Badge tone={replay.leakage.passed ? 'green' : 'red'}>
              <ShieldCheck className="mr-1 h-3 w-3" aria-hidden />
              Zero-leakage audit {replay.leakage.passed ? 'passed' : 'FAILED'} · {replay.leakage.checks.filter((c) => c.passed).length} of {replay.leakage.checks.length} checks
            </Badge>
          </div>
        )}

        {step === 1 && (
          <div className="mt-2 space-y-3">
            <p className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              {fmtDate(timeline.first_reported_to_who)} <span className="text-ink-soft">to</span> {fmtDate(timeline.designated_voc)}
            </p>
            <p className="max-w-2xl text-sm text-ink-soft">
              {timeline.variant} is first reported to the WHO and then named a variant of concern ({timeline.source}). The model has
              never seen the variant. Held back for the test:{' '}
              <strong className="text-ink">{unseen.holdout_count.toLocaleString()}</strong> mutations, made of{' '}
              <strong className="text-ink">{unseen.positives}</strong> that went on to be flagged as concerning after the cutoff
              ({summary.omicron_count} of them carried by Omicron) and <strong className="text-ink">{unseen.negatives.toLocaleString()}</strong> that never were.
            </p>
          </div>
        )}

        {step === 2 && (
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">
            Every held-out mutation is ranked by the frozen model, riskiest on the left. Each mark below is one mutation carried by
            Omicron, placed where the model ranked it among all {unseen.holdout_count.toLocaleString()}.
          </p>
        )}

        {step === 3 && (
          <div className="mt-2 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <Stat big={`${summary.within_top_10pct} of ${summary.omicron_count}`} label="in the top 10%" chance={`about ${summary.expected_by_chance_top_10pct} by chance`} />
              <Stat big={`${summary.within_top_20pct} of ${summary.omicron_count}`} label="in the top 20%" chance={`about ${summary.expected_by_chance_top_20pct} by chance`} />
              <Stat big={`${Math.round(summary.median_percentile)}th`} label="median percentile" chance="50th would be a coin flip" />
            </div>
            <p className="text-xs text-ink-soft">{missedNote}</p>
          </div>
        )}
      </div>

      {askedTheModel && (
        <AccessibleChart summary={spoken} table={table} className="mt-4">
          <div className="rounded-2xl bg-surface-2 p-4 sm:p-5">
            <div className="relative h-16" aria-hidden>
              <div className="absolute inset-x-0 top-6 h-4 rounded-full bg-white ring-1 ring-black/[0.06]" />
              <div
                className="absolute top-4 h-8 rounded-lg bg-brand-50 ring-1 ring-brand-200"
                style={{ left: 0, width: `${axisPos(0.1)}%` }}
              />
              <span className="absolute left-1.5 top-[-2px] text-[10px] font-semibold text-brand-700">top 10%</span>
              {mutations.map((m, i) => {
                const tier = tierOf(m);
                return (
                  <span
                    key={m.mutation}
                    className={cn(
                      'absolute rounded-full transition-all motion-reduce:transition-none',
                      tier === 'missed' ? 'top-6 h-4 w-1 bg-ink-soft/60' : 'top-4 h-8 w-1 bg-brand-600',
                      shown ? 'opacity-100' : 'opacity-0',
                    )}
                    style={{ left: `${axisPos(m.top_fraction)}%`, transitionDelay: reduceMotion ? '0ms' : `${i * 45}ms` }}
                  />
                );
              })}
            </div>
            <div className="relative mt-1 h-4 text-[10px] text-ink-soft" aria-hidden>
              {AXIS_TICKS.map((t) => (
                <span key={t} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${axisPos(t)}%` }}>
                  {Math.round(t * 100)}%
                </span>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-soft">
              Position among {unseen.holdout_count.toLocaleString()} held-out mutations, riskiest first. The axis is stretched near the top so the
              best-ranked marks stay readable.
            </p>

            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Omicron mutations and where each ranked">
              {mutations.map((m) => {
                const tier = tierOf(m);
                return (
                  <li key={m.mutation}>
                    <Badge tone={tier === 'top10' ? 'teal' : tier === 'top20' ? 'blue' : 'gray'}>
                      {m.mutation} · {fmtTop(m.top_fraction)}
                      {tier === 'missed' ? ' · missed' : ''}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </div>
        </AccessibleChart>
      )}

      <p className="mt-4 max-w-4xl text-[11px] leading-relaxed text-ink-soft">
        Fine print. Omicron was new as a combination, not change by change: {summary.seen_before_cutoff} of its {summary.omicron_count} mutations had
        already been recorded before the cutoff, {mostCommonBefore.join(', ')} among the most common. So the test is whether the model, using only
        evidence dated before the cutoff, ranked them above {unseen.negatives.toLocaleString()} mutations that never became a concern. Ranks are taken
        inside the {unseen.holdout_count.toLocaleString()} held-out mutations the AUROC is computed on, never against rows the model was fitted to. A
        mutation ranked low is not necessarily harmless; it may simply not be an antibody-escape change. This is a retrospective check, not a
        forecast, and a research simulation, not clinical guidance.
      </p>
    </Card>
  );
}

function Stat({ big, label, chance }: { big: string; label: string; chance: string }) {
  return (
    <div className="rounded-xl bg-white px-4 py-3 ring-1 ring-black/[0.05]">
      <p className="text-2xl font-semibold tracking-tight text-ink">{big}</p>
      <p className="text-xs font-medium text-ink">{label}</p>
      <p className="text-[11px] text-ink-soft">{chance}</p>
    </div>
  );
}
