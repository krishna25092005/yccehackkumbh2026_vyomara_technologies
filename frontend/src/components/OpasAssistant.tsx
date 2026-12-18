import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Bot, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { askOpasAssistant, fetchAssistantStatus, type AssistantTurn } from '@/lib/api';
import { solveCoupledOrganOde } from '@/lib/odeEngine';
import { getLanguageMeta } from '@/lib/translate';
import { useOpasStore } from '@/store/useOpasStore';

interface ChatMessage extends AssistantTurn {
  id: string;
  model?: string;
  error?: boolean;
}

const ROUTE_LABELS: Record<string, string> = {
  '/app': 'Dashboard (Overview & Live Run)',
  '/app/sequence-lab': 'Sequence Lab (FASTA Mutation Triage)',
  '/app/identify': 'Identify Pathogen (Trait & Organ Matching)',
  '/app/organ-explorer': 'Organ Explorer (3D Human Twin & Tropism)',
  '/app/simulation-lab': 'ODE Simulation (Within-Host Kinetics)',
  '/app/evaluation': 'Temporal Audit (Pre-Cutoff Benchmarks & Leakage)',
  '/app/references': 'References (Data Provenance & Sources)',
};

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="rounded bg-black/[0.06] px-1 py-0.5 font-mono text-[11px] text-ink">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedAssistantMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = (keyPrefix: number) => {
    if (paragraphLines.length === 0) return;
    blocks.push(
      <p key={`p-${keyPrefix}`} className="leading-relaxed">
        {renderInlineMarkdown(paragraphLines.join(' '))}
      </p>,
    );
    paragraphLines = [];
  };

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    const ordered = listItems[0].ordered;
    const Tag = ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={`l-${keyPrefix}`}
        className={cn('space-y-1.5 pl-4', ordered ? 'list-decimal' : 'list-disc')}
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed marker:text-brand-600">
            {renderInlineMarkdown(item.text)}
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph(idx);
      flushList(idx);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph(idx);
      flushList(idx);
      blocks.push(
        <p key={`h-${idx}`} className="pt-1 font-semibold text-ink">
          {renderInlineMarkdown(headingMatch[1])}
        </p>,
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph(idx);
      if (listItems.length > 0 && listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      flushParagraph(idx);
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    flushList(idx);
    paragraphLines.push(line);
  });

  flushParagraph(lines.length);
  flushList(lines.length + 1);

  return <div className="space-y-2">{blocks}</div>;
}

export function OpasAssistant() {
  const location = useLocation();
  const open = useOpasStore((s) => s.assistantOpen);
  const setOpen = useOpasStore((s) => s.setAssistantOpen);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const language = useOpasStore((s) => s.language);
  const backendOnline = useOpasStore((s) => s.backendOnline);
  const backendLabel = useOpasStore((s) => s.backendLabel);
  const pathogenMode = useOpasStore((s) => s.pathogenMode);
  const cutoffDate = useOpasStore((s) => s.cutoffDate);
  const lastJobId = useOpasStore((s) => s.lastJobId);
  const mutations = useOpasStore((s) => s.mutations);
  const selectedMutationId = useOpasStore((s) => s.selectedMutationId);
  const selectedOrgan = useOpasStore((s) => s.selectedOrgan);
  const organOnly = useOpasStore((s) => s.organOnly);
  const organInBody = useOpasStore((s) => s.organInBody);
  const anatomyPreset = useOpasStore((s) => s.anatomyPreset);
  const evidenceTimelineYear = useOpasStore((s) => s.evidenceTimelineYear);
  const affinityMult = useOpasStore((s) => s.affinityMult);
  const neutralization = useOpasStore((s) => s.neutralization);
  const abTiter = useOpasStore((s) => s.abTiter);
  const spilloverMult = useOpasStore((s) => s.spilloverMult);
  const scrubHour = useOpasStore((s) => s.scrubHour);
  const backendOde = useOpasStore((s) => s.backendOde);
  const backendTropism = useOpasStore((s) => s.backendTropism);
  const backendTargets = useOpasStore((s) => s.backendTargets);

  useEffect(() => {
    let active = true;
    fetchAssistantStatus()
      .then((res) => {
        if (active) setEnabled(res.enabled);
      })
      .catch(() => {
        if (active) setEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  const langMeta = getLanguageMeta(language);

  const selectedMutation = useMemo(
    () => mutations.find((m) => m.id === selectedMutationId) ?? mutations[0] ?? null,
    [mutations, selectedMutationId],
  );

  const odeSummary = useMemo(() => {
    if (backendOde?.summary) return backendOde.summary;
    const local = solveCoupledOrganOde({
      affinityMult,
      neutralization,
      abTiter,
      spilloverMult,
      escapeFactor: selectedMutation ? selectedMutation.escapeProbability * 0.65 : 0.25,
      viabilityFactor: selectedMutation ? selectedMutation.viabilityScore : 0.85,
    });
    return local.summary;
  }, [backendOde, affinityMult, neutralization, abTiter, spilloverMult, selectedMutation]);

  const sessionContext = useMemo(() => {
    const threats = mutations.filter((m) => m.tier === 'THREAT');
    const decoys = mutations.filter((m) => m.tier === 'DECOY');
    const uncertain = mutations.filter((m) => m.tier === 'UNCERTAIN');

    const peakEntries = Object.entries(odeSummary.peaks) as Array<[string, number]>;
    const dominantOrgan = peakEntries.reduce(
      (best, cur) => (cur[1] > best[1] ? cur : best),
      peakEntries[0] ?? ['lung', 0],
    )[0];

    return {
      current_page: ROUTE_LABELS[location.pathname] ?? location.pathname,
      route: location.pathname,
      backend_status: backendOnline ? backendLabel : 'Local Fallback Mode',
      pathogen_mode: pathogenMode,
      temporal_cutoff_date: cutoffDate,
      last_fasta_job_id: lastJobId,
      selected_mutation: selectedMutation
        ? {
            id: selectedMutation.id,
            sequence_id: selectedMutation.sequenceId,
            mutation_code: selectedMutation.mutationCode,
            position: selectedMutation.position,
            wt_residue: selectedMutation.wtResidue,
            mut_residue: selectedMutation.mutResidue,
            tier: selectedMutation.tier,
            escape_probability: selectedMutation.escapeProbability,
            viability_score: selectedMutation.viabilityScore,
            composite_risk: selectedMutation.compositeRisk,
            affinity_shift: selectedMutation.affinityShift,
            primary_organ: selectedMutation.primaryOrgan,
            uncertainty: selectedMutation.uncertainty,
            rationale: selectedMutation.rationale,
            provenance: selectedMutation.provenance,
          }
        : null,
      mutations_summary: {
        total_analyzed: mutations.length,
        threats_count: threats.length,
        decoys_count: decoys.length,
        uncertain_count: uncertain.length,
        top_variants: mutations.slice(0, 8).map((m) => ({
          sequence_id: m.sequenceId,
          mutation_code: m.mutationCode,
          tier: m.tier,
          escape_probability: m.escapeProbability,
          viability_score: m.viabilityScore,
          composite_risk: m.compositeRisk,
          affinity_shift: m.affinityShift,
          primary_organ: m.primaryOrgan,
        })),
      },
      organ_explorer: {
        selected_organ: selectedOrgan,
        organ_isolated: organOnly,
        organ_in_body: organInBody,
        anatomy_preset: anatomyPreset,
        evidence_timeline: evidenceTimelineYear,
      },
      ode_simulation: {
        source: backendOde ? 'FastAPI ODE Solver' : 'Local RK4 Engine',
        parameters: {
          affinity_multiplier: affinityMult,
          neutralization_rate: neutralization,
          antibody_titer: abTiter,
          spillover_multiplier: spilloverMult,
          scrub_hour: scrubHour,
        },
        dominant_organ: dominantOrgan,
        peak_loads: odeSummary.peaks,
        aucs: odeSummary.aucs,
        time_to_peak_hours: odeSummary.timeToPeakHours,
      },
      organ_tropism_reference: backendTropism?.organs ?? null,
      conserved_targets: backendTargets ? backendTargets.slice(0, 5) : null,
    };
  }, [
    location.pathname,
    backendOnline,
    backendLabel,
    pathogenMode,
    cutoffDate,
    lastJobId,
    selectedMutation,
    mutations,
    selectedOrgan,
    organOnly,
    organInBody,
    anatomyPreset,
    evidenceTimelineYear,
    backendOde,
    affinityMult,
    neutralization,
    abTiter,
    spilloverMult,
    scrubHour,
    odeSummary,
    backendTropism,
    backendTargets,
  ]);

  const quickPrompts = useMemo(() => {
    const organLabel = selectedOrgan.toUpperCase();
    if (selectedMutation) {
      return [
        `Explain ${selectedMutation.mutationCode} escape (${selectedMutation.escapeProbability}) & viability (${selectedMutation.viabilityScore})`,
        `Why is ${organLabel} peak load ${odeSummary.peaks[selectedOrgan]} in this run?`,
        'Which conserved targets remain viable here?',
      ];
    }
    return [
      `Why is ${organLabel} peak load ${odeSummary.peaks[selectedOrgan]} in this run?`,
      'How do I interpret escape vs viability in OPaS?',
      'What does the 2021-10-31 temporal cutoff prevent?',
    ];
  }, [selectedMutation, selectedOrgan, odeSummary.peaks]);

  async function sendQuestion(rawText: string) {
    const question = rawText.trim();
    if (!question || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
    };

    const history: AssistantTurn[] = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await askOpasAssistant({
        question,
        language,
        context: sessionContext,
        history,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          model: res.model,
        },
      ]);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unable to reach OPaS AI right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: detail,
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="no-print fixed bottom-4 right-4 z-40 sm:bottom-5 sm:right-5">
      {open ? (
        <section
          aria-label="OPaS AI Research Assistant"
          className="flex h-[540px] max-h-[82vh] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white shadow-2xl sm:w-[410px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-brand-gradient px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="notranslate truncate text-sm font-semibold leading-tight" translate="no">
                  OPaS AI
                </h2>
                <p className="truncate text-[11px] text-white/80">
                  Live session context · <span className="notranslate" translate="no">{langMeta.native}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close OPaS AI"
                aria-label="Close OPaS AI"
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Context strip */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-black/[0.06] bg-surface px-3.5 py-2 text-[11px] text-ink-soft">
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium text-ink shadow-soft">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  enabled === false ? 'bg-amber-500' : 'bg-emerald-500',
                )}
              />
              {pathogenMode === 'viral' ? 'Viral' : 'Bacterial'}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 font-medium text-ink shadow-soft">
              Organ: {selectedOrgan.toUpperCase()}
            </span>
            {selectedMutation && (
              <span className="notranslate max-w-[150px] truncate rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700" translate="no">
                {selectedMutation.mutationCode}
              </span>
            )}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-2xl bg-surface p-3.5 text-xs leading-relaxed text-ink">
                  <p className="font-semibold text-ink">Ask about your current simulation or pathogen run.</p>
                  <p className="mt-1 text-ink-soft">
                    OPaS AI reads your active variants, 5-organ ODE loads, receptor tropism, and temporal audit state—and replies in{' '}
                    <strong className="text-ink">{langMeta.native}</strong>. Domain topics only.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-soft">Suggested questions</p>
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendQuestion(q)}
                      disabled={sending}
                      className="block w-full rounded-2xl border border-black/[0.07] bg-white px-3 py-2 text-left text-xs text-ink transition hover:border-brand-300 hover:bg-brand-50/40"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={cn('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}
                >
                  <div
                    className={cn(
                      'notranslate max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                      m.role === 'user'
                        ? 'whitespace-pre-wrap bg-ink-black text-white'
                        : m.error
                          ? 'whitespace-pre-wrap border border-red-200 bg-red-50 text-red-700'
                          : 'bg-surface text-ink',
                    )}
                    translate="no"
                  >
                    {m.role === 'assistant' && !m.error ? (
                      <FormattedAssistantMessage content={m.content} />
                    ) : (
                      m.content
                    )}
                  </div>
                  {m.model && (
                    <span className="notranslate mt-1 px-1 text-[10px] text-ink-soft" translate="no">
                      {m.model.split('/').pop()?.replace(':free', '')}
                    </span>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 rounded-2xl bg-surface px-3.5 py-2.5 text-xs text-ink-soft">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
                Analyzing session context…
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="border-t border-black/[0.06] bg-white p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendQuestion(input);
                  }
                }}
                placeholder={`Ask OPaS AI in ${langMeta.native}...`}
                aria-label="Ask OPaS AI"
                className="max-h-24 min-h-[38px] flex-1 resize-none rounded-2xl bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-brand-500/40"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send question"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open OPaS AI Assistant"
          className="notranslate inline-flex items-center gap-2 rounded-full bg-brand-gradient p-3.5 text-xs font-semibold text-white shadow-[0_12px_30px_-8px_rgba(52,91,214,0.65)] transition hover:scale-[1.02] active:scale-[0.98] sm:px-4 sm:py-3"
          translate="no"
        >
          <Bot className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden />
          <span className="hidden sm:inline">OPaS AI</span>
        </button>
      )}
    </div>
  );
}
