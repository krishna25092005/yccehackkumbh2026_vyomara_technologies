import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Dna,
  FileText,
  FlaskConical,
  HeartPulse,
  Layers,
  Lock,
  Menu,
  Minus,
  Plus,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Logo } from '@/components/OpasLayout';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { HumanTwin } from '@/components/three/HumanTwin';
import { useReducedMotion } from 'motion/react';
import {
  EASE_OUT,
  FanCard,
  Parallax,
  Reveal,
  RollingText,
  SPRING,
  SpinBadge,
  StackCards,
  TiltIn,
  WordReveal,
  motion,
  useElementProgress,
} from '@/components/motion';

import aboutFastaImg from '@/assets/opas/about_fasta_triage.jpg';
import aboutFiveOrgansImg from '@/assets/opas/about_five_organs.jpg';
import aboutZeroLeakageImg from '@/assets/opas/about_zero_leakage.jpg';
import heroEscapeImg from '@/assets/opas/hero_escape_viability.jpg';
import heroTropismImg from '@/assets/opas/hero_receptor_tropism.jpg';
import heroOdeImg from '@/assets/opas/hero_ode_kinetics.jpg';
import moduleSequenceImg from '@/assets/opas/module_sequence_lab.jpg';
import moduleOrganImg from '@/assets/opas/module_organ_explorer.jpg';
import moduleSimImg from '@/assets/opas/module_simulation_audit.jpg';
import whyConservedImg from '@/assets/opas/why_conserved_targets.jpg';
import ctaBackdropImg from '@/assets/opas/cta_backdrop.webp';
import stepUploadImg from '@/assets/opas/step_upload.jpg';
import stepScoreImg from '@/assets/opas/step_score.jpg';
import stepSimulateImg from '@/assets/opas/step_simulate.jpg';

function Appear({
  children,
  delay = 0,
  y = 40,
  scale = 1,
  x = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  scale?: number;
  x?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y, x, scale }}
      animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      transition={{ ...SPRING, delay }}
    >
      {children}
    </motion.div>
  );
}

const NAV = [
  { href: '#about', label: 'About' },
  { href: '#features', label: 'Capabilities' },
  { href: '#modules', label: 'Modules' },
  { href: '#how', label: 'How it works' },
  { href: '#faq', label: 'FAQ' },
];

const HERO_FEATURES = [
  {
    n: '01',
    title: 'Escape & viability scoring',
    text: 'Rank unseen viral and bacterial mutations using pre-cutoff ESM-2 fitness and structural accessibility priors.',
    icon: Dna,
    img: heroEscapeImg,
  },
  {
    n: '02',
    title: 'Host-receptor tropism',
    text: 'Map surface-protein affinity shifts onto Human Protein Atlas and GTEx expression across five organ compartments.',
    icon: HeartPulse,
    img: heroTropismImg,
  },
  {
    n: '03',
    title: 'Coupled organ ODE kinetics',
    text: 'Simulate within-host pathogen load under immune pressure with live quantitative response to parameter changes.',
    icon: Activity,
    img: heroOdeImg,
  },
];

const MORE_FEATURES = [
  { n: '04', title: 'Blind mutant decoy gate', icon: ShieldCheck },
  { n: '05', title: 'Conserved vulnerability sites', icon: Layers },
  { n: '06', title: 'Pre-cutoff temporal holdout', icon: Lock },
  { n: '07', title: 'Bacterial AMR susceptibility', icon: FlaskConical },
  { n: '08', title: '7-level anatomy controls', icon: Sliders },
  { n: '09', title: 'EVAL_REPORT.md export', icon: FileText },
];

const MODULE_CARDS = [
  {
    title: 'Sequence & Decoy Lab',
    role: 'FASTA · QC · Threat Triage',
    text: 'Validate multi-FASTA sequences, align against canonical Spike or bacterial AMR loci, and separate real escape or tropism mutations from neutral decoys.',
    chips: ['IUPAC validation', 'Blind decoy filter', 'ESM-2 viability', 'Provenance'],
    cta: { to: '/app/sequence-lab', label: 'Open Sequence Lab' },
    img: moduleSequenceImg,
    panel: 'bg-brand-50',
  },
  {
    title: 'Organ Receptor Explorer',
    role: 'Nasal · Lung · Gut · CNS · Liver',
    text: 'Inspect normalized HPA and GTEx receptor densities (ACE2, TMPRSS2, FURIN, NRP1) with 7-level anatomical layer controls and timeline context.',
    chips: ['HPA Consensus', 'GTEx v8 TPM', '5 compartments', '7-level twin'],
    cta: { to: '/app/organ-explorer', label: 'Open Organ Explorer' },
    img: moduleOrganImg,
    panel: 'bg-surface',
  },
  {
    title: 'Simulation & Temporal Audit',
    role: 'ODEs · Holdout · EVAL_REPORT',
    text: 'Adjust receptor affinity and neutralization sliders to inspect live coupled ODE trajectories, conserved target pockets, and pre-cutoff AUROC metrics.',
    chips: ['Coupled ODEs', 'Live sliders', 'Zero-leakage audit', 'Markdown report'],
    cta: { to: '/app/simulation-lab', label: 'Launch Simulation Lab' },
    img: moduleSimImg,
    panel: 'bg-[#eaf6ff]',
  },
];

const STEPS = [
  {
    title: 'Upload blind FASTA',
    img: stepUploadImg,
    alt: 'Researcher typing on a laptop beside a rack of sample tubes',
    text: 'Submit unseen viral or bacterial sequences mixing escape/tropism variants with neutral decoys for instant Biopython-grade QC.',
  },
  {
    title: 'Score escape & tropism',
    img: stepScoreImg,
    alt: 'Scientist holding a sample tube up to the light',
    text: 'Evaluate pre-cutoff calibrated escape probability, ESM-2 viability, and organ-specific receptor susceptibility across five compartments.',
  },
  {
    title: 'Simulate organ kinetics',
    img: stepSimulateImg,
    alt: 'Researcher explaining curves on a whiteboard to colleagues',
    text: 'Solve coupled within-host ODE curves under immune pressure and export reproducible temporal-holdout metrics in EVAL_REPORT.md.',
  },
];

const FAQS = [
  {
    q: 'What is OPaS (Organism Pathogen Simulation)?',
    a: 'OPaS is a Predictive Pathogen Escape Host Entry and In-Body Tropism Simulator. It forecasts which unseen viral or bacterial mutations escape antibodies or antibiotics while remaining viable, maps them to human organ receptor expression, and simulates within-host compartmental kinetics.',
  },
  {
    q: 'How does OPaS enforce strict pre-cutoff temporal holdout?',
    a: 'All evolutionary conservation baselines, scalers, and calibrators are restricted strictly to pre-cutoff strains (such as pre-Omicron through 2021-10-31). Future Variants of Concern remain completely held out until evaluation.',
  },
  {
    q: 'Which organs are modeled in the coupled ODE simulator?',
    a: 'The ODE engine couples five physiological compartments: Nasal Cavity, Lungs, Gut, CNS/Brain, and Liver, driven by HPA/GTEx receptor densities, inter-organ spillover coupling, and adaptive immune neutralization.',
  },
  {
    q: 'Can receptor expression alone predict clinical infection?',
    a: 'No. Receptor expression profiles provide essential biological context for entry potential, not standalone clinical diagnosis. OPaS pairs receptor density with viability scoring, uncertainty intervals, and mechanistic kinetics.',
  },
];

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <span className={cn('eyebrow', dark && 'eyebrow-dark')}>{children}</span>;
}

function PillCta({
  to,
  children,
  dark,
  className,
}: {
  to: string;
  children: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <Link
      to={to}
      className={cn(
        'group inline-flex items-center gap-3 rounded-full py-1.5 pl-5 pr-1.5 text-sm font-semibold transition',
        dark ? 'bg-ink-black text-white hover:bg-ink' : 'bg-white text-ink shadow-soft hover:shadow-lift',
        className,
      )}
    >
      <RollingText>{children}</RollingText>
      <span
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full transition duration-500 group-hover:rotate-45',
          dark ? 'bg-white text-ink' : 'bg-ink-black text-white',
        )}
      >
        <ArrowUpRight className="h-4 w-4" />
      </span>
    </Link>
  );
}

function SplitHeading({
  muted,
  strong,
  className,
  center,
}: {
  muted: string;
  strong: string;
  className?: string;
  center?: boolean;
}) {
  return (
    <h2
      className={cn(
        'text-3xl font-semibold leading-[1.1] tracking-tight sm:text-[44px]',
        center && 'text-center',
        className,
      )}
    >
      <WordReveal text={muted} className="text-ink/40" blur /> <br className="hidden sm:block" />
      <WordReveal text={strong} blur delay={0.15} />
    </h2>
  );
}

function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Escape closes the mobile menu, so it is not only dismissable by tapping the backdrop.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <motion.header
      initial={reduce ? false : { y: -110 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 120, damping: 22, delay: 0.1 }}
      className={cn('fixed inset-x-0 top-0 z-50 transition-[padding] duration-300', scrolled ? 'py-3' : 'py-5')}
    >
      <div
        className={cn(
          'mx-auto flex max-w-[1320px] items-center justify-between gap-4 rounded-full px-4 transition-all duration-300 sm:px-6',
          scrolled && 'mx-3 bg-white/85 py-2 shadow-soft backdrop-blur-md sm:mx-6 xl:mx-auto',
        )}
      >
        <Link to="/" aria-label="OPaS home">
          <Logo light={!scrolled} />
        </Link>

        <nav className="hidden items-center gap-0.5 rounded-full bg-white/95 p-1 shadow-soft lg:flex">
          {NAV.map((n, i) => (
            <a
              key={n.href}
              href={n.href}
              className={cn(
                'rounded-full px-4 py-1.5 text-[13px] font-medium transition',
                i === 0 ? 'bg-surface text-ink' : 'text-ink/80 hover:bg-surface hover:text-ink',
              )}
            >
              {n.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher light={!scrolled} />
          <Link
            to="/app/sequence-lab"
            className={cn(
              'hidden whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition sm:inline-flex',
              scrolled ? 'text-ink hover:bg-surface' : 'text-white hover:bg-white/10',
            )}
          >
            Sequence Lab
          </Link>
          <PillCta to="/app" className="hidden whitespace-nowrap py-1 pl-4 text-[13px] sm:inline-flex">
            Open Dashboard
          </PillCta>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink shadow-soft lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {open && (
        // Tapping the backdrop is a pointer shortcut; Escape and the Close button
        // below cover the keyboard, so these handlers need no key equivalent.
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div className="fixed inset-0 z-50 bg-brand-950/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div className="m-3 rounded-4xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                onClick={() => setOpen(false)}
                className="block rounded-full px-4 py-3 text-[15px] font-medium text-ink hover:bg-surface"
              >
                {n.label}
              </a>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link to="/app/sequence-lab" className="rounded-full bg-surface py-3 text-center text-sm font-semibold">
                Sequence Lab
              </Link>
              <Link to="/app" className="rounded-full bg-ink-black py-3 text-center text-sm font-semibold text-white">
                Dashboard
              </Link>
            </div>
          </div>
        </div>
      )}
    </motion.header>
  );
}

function Hero() {
  const reduce = useReducedMotion();
  return (
    <section className="relative isolate min-h-[100svh] overflow-hidden bg-brand-950 text-white">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_60%_40%,#4569dc_0%,#243d8f_45%,#142645_100%)]" />

      <div className="mx-auto grid min-h-[100svh] max-w-[1320px] grid-cols-1 items-center gap-6 px-5 pt-24 pb-12 sm:px-8 lg:grid-cols-12 lg:pt-20">
        {/* Left: Brand, Headline, Tagline & CTAs */}
        <div className="flex flex-col justify-between gap-8 lg:col-span-6 lg:py-10">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">
              Organism Pathogen Simulation
            </p>
            <h1 className="leading-[0.95]">
              <Appear delay={0.15} y={39}>
                <span className="block font-display text-5xl font-light uppercase tracking-tight sm:text-[64px]">
                  OPaS
                </span>
              </Appear>
              <Appear delay={0.3} y={39}>
                <span className="mt-2 block text-5xl font-semibold uppercase tracking-tight sm:text-[74px]">
                  Pathogen
                </span>
              </Appear>
              <Appear delay={0.45} y={39}>
                <span className="block text-5xl font-semibold uppercase tracking-tight sm:text-[74px]">
                  Simulator
                </span>
              </Appear>
            </h1>
            <motion.div
              className="ml-[18%] mt-7 hidden h-16 w-px origin-top bg-white/80 sm:block"
              initial={reduce ? false : { scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.9, delay: 0.65, ease: EASE_OUT as unknown as [number, number, number, number] }}
            />
          </div>

          <div>
            <Appear delay={0.45} y={24}>
              <p className="max-w-lg text-xl font-semibold leading-snug tracking-tight text-white sm:text-2xl">
                Predictive Pathogen Escape Host Entry and In-Body Tropism Simulator
              </p>
            </Appear>
            <WordReveal
              as="p"
              onLoad
              blur
              delay={0.65}
              stagger={0.02}
              className="mt-3 block max-w-md text-[15px] leading-relaxed text-white/80"
              text="Rank unseen viral and bacterial mutations before an outbreak, map host-receptor tissue tropism, and simulate coupled 5-organ kinetics."
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Appear delay={0.6} y={0} scale={0.2}>
              <Link
                to="/app"
                className="group inline-flex items-center gap-3 rounded-full bg-white py-1.5 pl-5 pr-1.5 text-sm font-semibold text-ink shadow-soft transition hover:shadow-lift"
              >
                <RollingText>Launch OPaS Dashboard</RollingText>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-black text-white transition duration-500 group-hover:rotate-12">
                  <Activity className="h-4 w-4" />
                </span>
              </Link>
            </Appear>
            <Appear delay={0.75} y={0} x={10}>
              <Link
                to="/app/sequence-lab"
                className="group inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/90 transition hover:text-white"
              >
                <RollingText>Upload blind FASTA</RollingText>{' '}
                <ArrowUpRight className="h-4 w-4 transition duration-500 group-hover:rotate-45" />
              </Link>
            </Appear>
          </div>
        </div>

        {/* Right: Large Scroll-Rotating Own 3D Human Model (Complete Head Down to Shoulders) */}
        <div className="relative flex items-center justify-center lg:col-span-6">
          <div className="pointer-events-none absolute inset-8 rounded-full bg-brand-400/20 blur-3xl" />
          <HumanTwin
            mode="preview"
            bust
            scrollRotate
            label="Interactive 3D Human Anatomical Model"
            className="h-[440px] w-full bg-transparent sm:h-[560px] lg:h-[640px]"
          />
        </div>
      </div>
    </section>
  );
}

const ABOUT_TILES = [
  {
    img: aboutFastaImg,
    title: 'Blind FASTA triage',
    text: 'Separate threats from decoys',
    fan: { rotate: -18, x: -270, y: 36 },
  },
  {
    img: aboutFiveOrgansImg,
    title: '5-organ tropism',
    text: 'Nasal, Lung, Gut, CNS, Liver',
    fan: { rotate: 0, x: 0, y: -12 },
  },
  {
    img: aboutZeroLeakageImg,
    title: 'Zero leakage',
    text: 'Strict pre-cutoff holdout',
    fan: { rotate: 18, x: 270, y: 36 },
  },
];

function AboutTile({ t }: { t: (typeof ABOUT_TILES)[number] }) {
  return (
    <div className="group relative flex h-72 w-60 flex-col justify-end overflow-hidden rounded-4xl p-5 text-white shadow-lift">
      <img
        src={t.img}
        alt={t.title}
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-110"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
      <div className="relative text-left">
        <p className="text-lg font-semibold leading-tight tracking-tight">{t.title}</p>
        <p className="mt-1 text-sm text-white/80">{t.text}</p>
      </div>
    </div>
  );
}

function About() {
  const { ref, progress } = useElementProgress(['start end', 'center center']);
  return (
    <section id="about" className="scroll-mt-24 overflow-hidden bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-5xl px-5 text-center">
        <Reveal y={20}>
          <Eyebrow>About OPaS</Eyebrow>
        </Reveal>
        <WordReveal
          as="p"
          blur
          stagger={0.03}
          className="mt-6 block text-2xl font-semibold leading-snug tracking-tight sm:text-[44px] sm:leading-[1.2]"
          text="Surveillance that waits for spread reacts too late. OPaS ranks unseen mutations before an outbreak and links them"
          muted="to host-receptor tissue tropism."
        />
      </div>

      <div ref={ref}>
        <div className="relative mx-auto mt-20 hidden h-[340px] max-w-4xl items-center justify-center md:flex">
          {[ABOUT_TILES[0], ABOUT_TILES[2], ABOUT_TILES[1]].map((t) => (
            <FanCard key={t.title} progress={progress} rotate={t.fan.rotate} x={t.fan.x} y={t.fan.y} className="absolute">
              <AboutTile t={t} />
            </FanCard>
          ))}
        </div>
        <div className="mx-auto mt-16 flex flex-col items-center gap-6 px-5 md:hidden">
          {ABOUT_TILES.map((t, i) => (
            <Reveal key={t.title} delay={i * 0.1}>
              <AboutTile t={t} />
            </Reveal>
          ))}
        </div>
      </div>

      <Reveal className="mt-14 text-center" y={20}>
        <a
          href="#how"
          className="group inline-flex items-center gap-2 rounded-full border border-black/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-ink-black hover:text-white"
        >
          <RollingText>See how it works</RollingText>{' '}
          <ArrowUpRight className="h-4 w-4 transition duration-500 group-hover:rotate-45" />
        </a>
      </Reveal>
    </section>
  );
}

function Marquee() {
  const items = Array.from({ length: 4 }, () => 'ORGANISM PATHOGEN SIMULATION');
  return (
    <div className="overflow-hidden bg-white py-6" aria-hidden>
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
        {[...items, ...items].map((t, i) => (
          <span key={i} className="flex items-center gap-10 text-5xl font-semibold tracking-tight text-black/10 sm:text-[66px]">
            {t} <span className="h-3 w-3 rounded-full bg-brand-600/40" />
          </span>
        ))}
      </div>
    </div>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-24 bg-fade-grey py-24 sm:py-28">
      <div className="mx-auto max-w-[1200px] px-5">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <Reveal y={20}>
              <Eyebrow>Capabilities</Eyebrow>
            </Reveal>
            <SplitHeading className="mt-5" muted="Prospective pathogen" strong="surveillance & simulation" />
          </div>
          <Reveal as="p" delay={0.2} className="max-w-sm text-[15px] leading-relaxed text-ink-soft">
            From blind FASTA validation and ESM-2 escape scoring to 5-compartment coupled ODE kinetics on one unified platform.
          </Reveal>
        </div>

        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {HERO_FEATURES.map((f, i) => (
            <Reveal
              key={f.n}
              delay={i * 0.1}
              y={24}
              className="group relative flex min-h-[320px] flex-col justify-between overflow-hidden rounded-4xl p-7 text-white shadow-lift"
            >
              <img
                src={f.img}
                alt={f.title}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-brand-950/90 via-brand-950/45 to-brand-950/25" />
              <div className="relative flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white/80">{f.n}</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm">
                  <f.icon className="h-5 w-5" />
                </span>
              </div>
              <div className="relative">
                <h3 className="text-2xl font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/85">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MORE_FEATURES.map((m) => (
            <div key={m.n} className="flex items-center justify-between rounded-3xl bg-white px-5 py-4 shadow-soft">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <m.icon className="h-4 w-4" />
                </span>
                <span className="text-sm font-semibold text-ink">{m.title}</span>
              </div>
              <span className="font-display text-xs font-bold text-ink/40">{m.n}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Modules() {
  return (
    <section id="modules" className="scroll-mt-24 bg-white py-24 sm:py-28">
      <div className="mx-auto max-w-[1100px] px-5">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>Core modules</Eyebrow>
          </Reveal>
          <SplitHeading center className="mt-5" muted="Built for" strong="computational surveillance" />
        </div>

        <div className="mt-14">
          <StackCards
            items={MODULE_CARDS.map((r) => (
              <div
                key={r.title}
                className={cn(
                  'grid gap-6 rounded-4xl border border-black/5 p-7 shadow-lift md:grid-cols-[1.15fr_0.85fr] md:p-10',
                  r.panel,
                )}
              >
                <div className="flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-brand-600">{r.role}</span>
                    <h3 className="mt-2 text-3xl font-semibold tracking-tight text-ink">{r.title}</h3>
                    <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-soft">{r.text}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {r.chips.map((c) => (
                        <span key={c} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-ink shadow-soft">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-7">
                    <PillCta to={r.cta.to} dark>
                      {r.cta.label}
                    </PillCta>
                  </div>
                </div>
                <div className="relative min-h-[240px] overflow-hidden rounded-3xl bg-white shadow-soft">
                  <img
                    src={r.img}
                    alt={r.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            ))}
          />
        </div>
      </div>
    </section>
  );
}

function Results() {
  const stats = [
    { v: '0.87', l: 'Pre-cutoff holdout AUROC (vs 0.50 random)' },
    { v: '5 organs', l: 'Nasal, Lung, Gut, CNS & Liver coupled' },
    { v: '7 levels', l: 'Adjustable anatomical twin layers' },
    { v: '0 leakage', l: 'Post-cutoff strains isolated in audit' },
  ];
  return (
    <section className="bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-[1200px] px-5">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>Validation</Eyebrow>
          </Reveal>
          <SplitHeading center className="mt-5" muted="Measurable rigor." strong="Zero temporal leakage." />
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal
              key={s.l}
              delay={i * 0.08}
              y={18}
              duration={0.65}
              ease={EASE_OUT}
              className="rounded-4xl bg-surface p-6 transition-shadow duration-500 hover:shadow-soft"
            >
              <p className="text-4xl font-semibold tracking-tight text-brand-600">{s.v}</p>
              <p className="mt-2 text-sm text-ink-soft">{s.l}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function WhyOpas() {
  return (
    <section className="bg-white pb-24 sm:pb-28">
      <div className="mx-auto max-w-[1000px] px-5">
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Reveal x={-40} y={0} duration={0.6} className="flex min-h-[280px] flex-col justify-between rounded-4xl bg-brand-600 p-7 text-white">
            <span className="w-fit rounded-full bg-ink-black px-3 py-1 text-xs font-semibold">Zero leakage</span>
            <div>
              <Lock className="mb-4 h-8 w-8 text-white/80" />
              <h3 className="text-3xl font-semibold leading-tight tracking-tight">
                Pre-cutoff
                <br />
                by design
              </h3>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/80">
                Strict cutoff gating prevents post-cutoff strain data from leaking into training, normalization, or calibration.
              </p>
            </div>
          </Reveal>
          <Reveal x={40} y={0} duration={0.6} delay={0.1} className="flex min-h-[280px] flex-col justify-between rounded-4xl bg-surface p-7">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-soft">Mechanistic</span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold shadow-soft">Live ODEs</span>
            </div>
            <div>
              <BarChart3 className="mb-4 h-8 w-8 text-brand-600" />
              <h3 className="text-3xl font-semibold leading-tight tracking-tight">
                Quantitative
                <br />
                kinetics
              </h3>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">
                Organ pathogen load curves react instantaneously and quantitatively when receptor affinity or neutralization changes.
              </p>
            </div>
          </Reveal>
          <div className="md:col-span-2">
            <TiltIn className="grid gap-6 rounded-4xl bg-ink-black p-5 text-white md:grid-cols-[1fr_1fr] md:p-7">
              <div className="relative min-h-[260px] overflow-hidden rounded-3xl">
                <img
                  src={whyConservedImg}
                  alt="Scientist examining a molecular model"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-col justify-center gap-4 md:pr-4">
                <span className="text-xs font-medium text-white/50">MED-02 Surveillance</span>
                <h3 className="text-3xl font-semibold leading-tight tracking-tight">
                  Conserved vulnerability targets
                </h3>
                <p className="text-sm leading-relaxed text-white/70">
                  Identify mutation-constrained epitopes and therapeutic binding pockets where escape incurs severe ESM-2 viability penalties.
                </p>
                <ul className="space-y-2 text-sm text-white/80">
                  {[
                    'EVEscape & Bloom Lab DMS benchmarks',
                    'NCBI NDARO & BV-BRC bacterial AMR mode',
                    'Automated EVAL_REPORT.md export',
                  ].map((x) => (
                    <li key={x} className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-brand-300" /> {x}
                    </li>
                  ))}
                </ul>
                <div>
                  <PillCta to="/app/evaluation">Inspect Temporal Audit</PillCta>
                </div>
              </div>
            </TiltIn>
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const { ref, progress } = useElementProgress(['start 0.85', 'end 0.6']);
  return (
    <section id="how" className="scroll-mt-24 bg-white pb-24 sm:pb-28">
      <div className="mx-auto max-w-[1000px] px-5">
        <Reveal y={20}>
          <Eyebrow>How it works</Eyebrow>
        </Reveal>
        <div ref={ref} className="relative mt-12 grid gap-10 md:grid-cols-3">
          <div className="absolute left-0 right-0 top-6 hidden h-px bg-black/10 md:block" />
          <motion.div className="absolute left-0 right-0 top-6 hidden h-px origin-left bg-brand-600 md:block" style={{ scaleX: progress }} />
          {STEPS.map((s, i) => (
            <Reveal key={s.title} y={18} duration={0.65} ease={EASE_OUT} delay={[0.08, 0.34, 0.6][i]} className="relative">
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-black/10 bg-white text-sm font-semibold shadow-soft">
                0{i + 1}
              </span>
              <img src={s.img} alt={s.alt} loading="lazy" className="mt-6 aspect-[3/2] w-full rounded-3xl object-cover shadow-soft" />
              <h3 className="mt-6 text-2xl font-semibold leading-tight tracking-tight">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{s.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="scroll-mt-24 bg-fade-grey py-24 sm:py-28">
      <div className="mx-auto max-w-3xl px-5">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>FAQs</Eyebrow>
          </Reveal>
          <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-[44px]">
            <WordReveal text="Frequently" blur /> <WordReveal text="Asked" className="text-ink/40" blur delay={0.1} />{' '}
            <WordReveal text="Questions" blur delay={0.2} />
          </h2>
        </div>
        <div className="mt-12 space-y-3">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <Reveal key={f.q} delay={i * 0.07} y={30} className={cn('rounded-3xl border border-black/5 bg-white transition-shadow', isOpen && 'shadow-soft')}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                  onClick={() => setOpen(isOpen ? -1 : i)}
                  aria-expanded={isOpen}
                >
                  <span className="text-lg font-medium tracking-tight">{f.q}</span>
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition duration-300', isOpen ? 'rotate-180 bg-brand-600 text-white' : 'bg-surface')}>
                    {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </span>
                </button>
                <div className={cn('grid transition-all duration-300', isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                  <div className="overflow-hidden">
                    <p className="px-6 pb-6 text-[15px] leading-relaxed text-ink-soft">{f.a}</p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function CtaBanner() {
  return (
    <section className="bg-white py-20">
      <div className="mx-auto max-w-[1200px] px-5">
        <Reveal scale={0.94} y={60} duration={0.7} ease={EASE_OUT} className="relative isolate overflow-hidden rounded-5xl bg-brand-950 px-6 py-20 text-center text-white sm:py-28">
          <Parallax className="!absolute inset-0 -z-10" distance={60}>
            <img src={ctaBackdropImg} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-brand-950/75" />
          </Parallax>
          <SpinBadge text="OPaS · MED-02" className="absolute left-6 top-6 hidden text-white/80 md:flex">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white p-1.5">
              <img src="/opas-icon.png" alt="OPaS" className="h-full w-full object-contain" />
            </span>
          </SpinBadge>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-6xl">
            <WordReveal text="Organism Pathogen" blur />
            <br />
            <WordReveal text="Simulation" className="text-white/60" blur delay={0.25} />
          </h2>
          <Reveal as="p" delay={0.3} y={20} className="mx-auto mt-5 max-w-xl text-[15px] text-white/85">
            Predictive Pathogen Escape Host Entry and In-Body Tropism Simulator — ready for blind FASTA triage and live coupled ODE evaluation.
          </Reveal>
          <Reveal delay={0.45} y={0} scale={0.6} className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/app" className="group inline-flex items-center gap-3 rounded-full bg-brand-600 py-1.5 pl-5 pr-1.5 text-sm font-semibold transition hover:bg-brand-500">
              <RollingText>Open OPaS Dashboard</RollingText>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-ink transition duration-500 group-hover:-rotate-45">
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
            <Link to="/app/evaluation" className="group inline-flex items-center rounded-full px-5 py-3 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/10">
              <RollingText>Temporal Holdout Report</RollingText>
            </Link>
          </Reveal>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="relative overflow-hidden bg-brand-gradient text-white">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 pb-10 pt-20 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-md text-xl font-semibold leading-snug tracking-tight text-white/95">
            Organism Pathogen Simulation — Predictive Pathogen Escape Host Entry and In-Body Tropism Simulator.
          </p>
          <Link
            to="/app"
            className="group mt-8 inline-flex rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-white/50 transition hover:bg-white hover:text-brand-700"
          >
            <RollingText>Launch Dashboard</RollingText>
          </Link>
        </div>
        <div>
          <p className="text-xs text-white/60">Navigation</p>
          <ul className="mt-4 space-y-2.5 text-[15px] font-medium">
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="tap-link inline-block hover:underline">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs text-white/60">Workspace</p>
          <ul className="mt-4 space-y-2.5 text-[15px] font-medium">
            <li><Link to="/app" className="tap-link inline-block hover:underline">Dashboard</Link></li>
            <li><Link to="/app/sequence-lab" className="tap-link inline-block hover:underline">Sequence Lab</Link></li>
            <li><Link to="/app/organ-explorer" className="tap-link inline-block hover:underline">Organ Explorer</Link></li>
            <li><Link to="/app/simulation-lab" className="tap-link inline-block hover:underline">ODE Simulation</Link></li>
            <li><Link to="/app/evaluation" className="tap-link inline-block hover:underline">Temporal Audit</Link></li>
            <li><Link to="/app/references" className="tap-link inline-block hover:underline">References</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/15 py-5 text-center text-xs text-white/75">
        OPaS (Organism Pathogen Simulation) · Vyomara Technologies · MED-02 Research Platform
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white text-ink">
      <Navbar />
      <main>
        <Hero />
        <About />
        <Marquee />
        <Features />
        <Modules />
        <Results />
        <WhyOpas />
        <HowItWorks />
        <Faq />
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}
