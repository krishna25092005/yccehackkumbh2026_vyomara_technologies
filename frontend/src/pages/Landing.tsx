import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Box,
  Check,
  Cpu,
  Database,
  Dna,
  FlaskConical,
  Lock,
  Menu,
  Microscope,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { Logo } from '@/components/AppShell';
import {
  Appear,
  EASE_OUT,
  FanCard,
  Parallax,
  Reveal,
  RollingText,
  SpinBadge,
  StackCards,
  TiltIn,
  WordReveal,
  motion,
  useElementProgress,
} from '@/components/motion';
import { cn } from '@/lib/cn';
import { useReducedMotion } from 'motion/react';

const NAV = [
  { href: '#about', label: 'About' },
  { href: '#features', label: 'Labs' },
  { href: '#engines', label: 'Engines' },
  { href: '#how', label: 'Workflow' },
  { href: '#faq', label: 'FAQ' },
];

const HERO_FEATURES = [
  {
    n: '01',
    title: 'Sequence Lab & Decoy Gate',
    to: '/app/sequences',
    text: 'Biopython FASTA parsing, nucleotide/protein auto-detection, synonymous decoy rejection, SARS-CoV-2 Spike ML & NCBI NDARO AMR.',
    icon: Dna,
    tone: 'from-brand-600 to-brand-900',
  },
  {
    n: '02',
    title: '3D Organ Digital Twin',
    to: '/app/tropism',
    text: 'Three.js anatomical body twin driven by 95 curated HPA Consensus, GTEx RNA & IHC receptor expression profiles across 5 organs.',
    icon: Activity,
    tone: 'from-ink to-ink-black',
  },
  {
    n: '03',
    title: '3Dmol & BioNeMo DiffDock',
    to: '/app/targets',
    text: 'Interactive 6M0J/6VXX WebGL residue escape & conservation heatmaps overlaid with live NVIDIA DiffDock ligand poses.',
    icon: Box,
    tone: 'from-[#0b3d66] to-brand-950',
  },
];

const MORE_FEATURES = [
  { n: '04', title: 'Coupled 5-Organ ODEs', to: '/app/simulation', icon: FlaskConical },
  { n: '05', title: 'Conserved Target Cocktails', to: '/app/targets', icon: Target },
  { n: '06', title: 'Bacterial NDARO AMR', to: '/app/sequences', icon: ShieldAlert },
  { n: '07', title: 'Influenza · Nipah · Lassa', to: '/app/tropism', icon: Microscope },
  { n: '08', title: 'SHA-256 Leakage Audit', to: '/app/evaluation', icon: ShieldCheck },
  { n: '09', title: 'Supabase + SQLite Sync', to: '/app/evaluation', icon: Database },
];

const ENGINES = [
  {
    title: 'Viral Escape & Viability Engine',
    role: 'ESM2 · XGBoost · Pre-Cutoff 2021-10-31',
    text: 'Extracts 40 strictly sequence-intrinsic & pre-cutoff features (ESM2 masked-marginal LLR, PCA embeddings, WCN accessibility, ACE2 distance, Ab footprints) to predict Omicron-era escape without post-cutoff leakage.',
    chips: ['VOC AUROC 0.8329', 'Bloom DMS 0.8062', 'Starr Folding 0.8414', 'Blind Decoy Gate'],
    cta: { to: '/app/sequences', label: 'Open Sequence Lab' },
    icon: Dna,
    panel: 'bg-brand-50',
  },
  {
    title: 'In-Body Tropism & SciPy ODE Twin',
    role: 'HPA v24 + GTEx · 16-Variable RK45',
    text: 'Maps variant receptor affinity & furin cleavage shifts onto Nasal, Lung, Gut, CNS & Liver receptor densities, solving coupled infection, dissemination & adaptive immunity dynamics over 168h.',
    chips: ['5 Organs Coupled', 'Three.js 3D Twin', 'What-If Comparator', 'Wild-Type Delta'],
    cta: { to: '/app/simulation', label: 'Launch Simulation Lab' },
    icon: Activity,
    panel: 'bg-surface',
  },
  {
    title: 'Conserved Targets & BioNeMo NIM',
    role: '3Dmol.js · DiffDock · GenMol',
    text: 'Finds mutation-intolerant low-escape domains (HR1, S2 Linker, FP, RBD Core), plans orthogonal multi-domain cocktails, and docks small-molecule probes directly onto 6M0J/6VXX.',
    chips: ['6M0J & 6VXX PDB', 'Cocktail Barrier', 'NVIDIA DiffDock', 'NVIDIA GenMol'],
    cta: { to: '/app/targets', label: 'Explore 3D Targets' },
    icon: Box,
    panel: 'bg-[#eaf6ff]',
  },
];

const STEPS = [
  {
    title: 'Upload or Paste FASTA',
    text: 'Drop viral or bacterial nucleotide/protein FASTA mixtures, or launch the 7-record blind stage test to separate real threats from synonymous and non-viable decoys.',
  },
  {
    title: 'Score Escape & Tropism',
    text: 'ESM2 + pre-cutoff ensembles score mutation escape, viability, and ACE2/furin shifts, automatically routing receptor multipliers into the 5-organ HPA/GTEx map.',
  },
  {
    title: 'Simulate & Target',
    text: 'Scrub coupled multi-organ ODE curves over 168h, inspect 3Dmol.js conserved vulnerability motifs, and run optional NVIDIA BioNeMo DiffDock docking.',
  },
];

const FAQS = [
  {
    q: 'How does PATHOSCOPE guarantee zero future data leakage?',
    a: 'All training labels, scalers, PCA projections, and feature columns are locked strictly before 2021-10-31. An automated LeakageGuard verifies zero mutation key overlap (0 shared mutations across train=16,980 and holdout=3,892) and rejects any forbidden post-cutoff columns, emitting SHA-256 split digests.',
  },
  {
    q: 'How does the Blind Mutant FASTA Decoy Gate work?',
    a: 'Records are scored purely from aligned sequence mutations—headers are ignored. Synonymous nucleotide variants yield 0 amino-acid changes (classified neutral_decoy), premature stop codons or truncations trigger non_viable, and viable escape/AMR clusters are separated from conservative background substitutions.',
  },
  {
    q: 'Which pathogens are supported across FASTA & Organ Tropism?',
    a: 'FASTA analysis supports SARS-CoV-2 Spike (full genome, CDS, or RBD fragments), NCBI NDARO bacterial AMR genes, and NCBI RefSeq panels for Influenza A (H1N1 HA), Nipah virus (G), and Lassa virus (GPC), all routed directly into the 5-organ HPA/GTEx & ODE simulator.',
  },
  {
    q: 'Are NVIDIA BioNeMo NIM and Supabase Auth required to run?',
    a: 'No. Core ESM2 scoring, ODE simulations, 3Dmol.js heatmaps, and SQLite persistence run 100% locally. When NVIDIA_API_KEY and Supabase JWKS/credentials are provided, optional BioNeMo DiffDock/GenMol and full 9-table Supabase cloud persistence activate automatically.',
  },
  {
    q: 'Are tropism indices or ODE curves a clinical diagnosis?',
    a: 'No. Host receptor expression reflects biological entry context, and ODE outputs represent normalized compartmental pathogen kinetics for computational surveillance research—not patient clinical diagnosis.',
  },
];

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <span className={cn('eyebrow', dark && 'eyebrow-dark')}>{children}</span>;
}

function PillCta({ to, children, dark, className }: { to: string; children: ReactNode; dark?: boolean; className?: string }) {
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

function SplitHeading({ muted, strong, className, center }: { muted: string; strong: string; className?: string; center?: boolean }) {
  return (
    <h2 className={cn('text-3xl font-semibold leading-[1.1] tracking-tight sm:text-[44px]', center && 'text-center', className)}>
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
        <Link to="/" aria-label="PATHOSCOPE home">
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
          <Link
            to="/app/evaluation"
            className={cn(
              'hidden whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition sm:inline-flex',
              scrolled ? 'text-ink hover:bg-surface' : 'text-white hover:bg-white/10',
            )}
          >
            Audit Report
          </Link>
          <PillCta to="/app" className="hidden whitespace-nowrap py-1 pl-4 text-[13px] sm:inline-flex">
            Launch Workspace
          </PillCta>
          <button
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink shadow-soft lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-brand-950/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)}>
          <div className="m-3 rounded-4xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded-full bg-surface">
                <X className="h-5 w-5" />
              </button>
            </div>
            {NAV.map((n) => (
              <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="block rounded-full px-4 py-3 text-[15px] font-medium text-ink hover:bg-surface">
                {n.label}
              </a>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link to="/app/evaluation" className="rounded-full bg-surface py-3 text-center text-sm font-semibold">
                Audit Report
              </Link>
              <Link to="/app" className="rounded-full bg-ink-black py-3 text-center text-sm font-semibold text-white">
                Launch Workspace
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
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(75%_65%_at_65%_38%,#4569dc_0%,#243d8f_42%,#142645_82%,#0b152a_100%)]" />
      <div className="pointer-events-none absolute -right-24 top-16 -z-10 h-[520px] w-[520px] rounded-full border border-white/10" />
      <div className="pointer-events-none absolute -right-8 top-32 -z-10 h-[360px] w-[360px] rounded-full border border-brand-300/20" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(11,21,42,.82)_0%,rgba(14,28,64,.35)_45%,rgba(14,28,64,.15)_100%)]" />

      <div className="mx-auto grid min-h-[100svh] max-w-[1320px] grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col justify-between gap-10 pb-10 pt-32 lg:pb-14 lg:pt-[18vh]">
          <div>
            <h1 className="leading-[0.95]">
              <Appear delay={0.15} y={39}>
                <span className="block font-display text-4xl font-light uppercase tracking-tight text-brand-200 sm:text-[58px]">
                  Predictive
                </span>
              </Appear>
              <Appear delay={0.35} y={39}>
                <span className="mt-2 block text-5xl font-semibold uppercase tracking-tight sm:text-[84px]">Pathogen</span>
              </Appear>
              <Appear delay={0.55} y={39}>
                <span className="block text-5xl font-semibold uppercase tracking-tight sm:text-[84px]">Escape</span>
              </Appear>
            </h1>
            <motion.div
              className="ml-[22%] mt-10 hidden h-24 w-px origin-top bg-white/75 sm:block"
              initial={reduce ? false : { scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.9, delay: 0.75, ease: EASE_OUT as unknown as [number, number, number, number] }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Appear delay={0.6} y={0} scale={0.2}>
              <Link
                to="/app/sequences"
                className="group inline-flex items-center gap-3 rounded-full bg-white py-1.5 pl-5 pr-1.5 text-sm font-semibold text-ink shadow-soft transition hover:shadow-lift"
              >
                <RollingText>Run Blind FASTA Demo</RollingText>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-black text-white transition duration-500 group-hover:rotate-12">
                  <Dna className="h-4 w-4" />
                </span>
              </Link>
            </Appear>
            <Appear delay={0.75} y={0} x={-10}>
              <Link to="/app" className="group inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/90 transition hover:text-white">
                <RollingText>Open surveillance workspace</RollingText>
                <ArrowUpRight className="h-4 w-4 transition duration-500 group-hover:rotate-45" />
              </Link>
            </Appear>
          </div>
        </div>

        <div className="flex flex-col justify-end pb-14 lg:pb-[12vh]">
          <Appear delay={0.4} y={40} className="mb-6 hidden rounded-4xl border border-white/15 bg-white/[0.08] p-6 backdrop-blur-md lg:block">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-100">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Live MED-02 Telemetry
              </span>
              <span className="text-xs text-white/60">Cutoff 2021-10-31</span>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {[
                { k: 'VOC AUROC', v: '0.8329', sub: '+0.333 vs rnd' },
                { k: 'Organ Twin', v: '5 Organs', sub: 'HPA + GTEx ODE' },
                { k: 'Decoy Gate', v: '7 / 7', sub: 'Blind FASTA pass' },
              ].map((m) => (
                <div key={m.k} className="rounded-2xl bg-black/25 p-3">
                  <p className="text-[11px] text-white/60">{m.k}</p>
                  <p className="mt-1 text-lg font-semibold tracking-tight text-white">{m.v}</p>
                  <p className="text-[10px] text-brand-200">{m.sub}</p>
                </div>
              ))}
            </div>
          </Appear>

          <Appear delay={0.45} y={40}>
            <p className="text-3xl font-semibold uppercase leading-[1.02] tracking-tight sm:text-[54px]">
              &amp; Organ
              <br />
              Tropism
            </p>
          </Appear>
          <WordReveal
            as="p"
            onLoad
            blur
            delay={0.7}
            stagger={0.025}
            className="mt-4 block max-w-md text-[15px] leading-relaxed text-white/85"
            text="From blind FASTA mutation calling and ESM2 escape scoring to 3D organ tropism, SciPy ODE kinetics, and BioNeMo docking."
          />
        </div>
      </div>
    </section>
  );
}

function useWide(query = '(min-width: 768px)') {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

const ABOUT_TILES = [
  {
    icon: Dna,
    title: 'ESM2 + XGBoost',
    text: '40 strictly pre-cutoff features · AUROC 0.8329',
    cls: 'bg-brand-600 text-white',
    sub: 'text-white/75',
    ic: 'bg-white/15 ring-white/25',
    fan: { rotate: -18, x: -270, y: 36 },
  },
  {
    icon: Activity,
    title: '5-Organ Twin',
    text: 'HPA v24 + GTEx + SciPy RK45 kinetics',
    cls: 'bg-white text-ink ring-1 ring-black/5',
    sub: 'text-ink-soft',
    ic: 'bg-brand-50 text-brand-600 ring-brand-100',
    fan: { rotate: 0, x: 0, y: -12 },
  },
  {
    icon: ShieldCheck,
    title: 'Zero Leakage',
    text: 'Cryptographic SHA-256 split verification',
    cls: 'bg-ink-black text-white',
    sub: 'text-white/65',
    ic: 'bg-white/10 ring-white/20',
    fan: { rotate: 18, x: 270, y: 36 },
  },
];

function AboutTile({ t }: { t: (typeof ABOUT_TILES)[number] }) {
  return (
    <div className={cn('flex h-72 w-60 flex-col justify-between rounded-4xl p-6 shadow-lift', t.cls)}>
      <span className={cn('flex h-12 w-12 items-center justify-center rounded-full ring-1', t.ic)}>
        <t.icon className="h-5 w-5" />
      </span>
      <div className="text-left">
        <p className="text-lg font-semibold leading-tight tracking-tight">{t.title}</p>
        <p className={cn('mt-1 text-sm', t.sub)}>{t.text}</p>
      </div>
    </div>
  );
}

function About() {
  const wide = useWide();
  const { ref, progress } = useElementProgress(['start end', 'center center']);
  return (
    <section id="about" className="scroll-mt-24 overflow-hidden bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-5xl px-5 text-center">
        <Reveal y={20}>
          <Eyebrow>About MED-02</Eyebrow>
        </Reveal>
        <WordReveal
          as="p"
          blur
          stagger={0.03}
          className="mt-6 block text-2xl font-semibold leading-snug tracking-tight sm:text-[42px] sm:leading-[1.2]"
          text="Built for computational pathogen surveillance. PATHOSCOPE connects sequence mutations to antibody escape, receptor affinity"
          muted="and coupled multi-organ infection dynamics."
        />
      </div>

      <div ref={ref}>
        {wide ? (
          <div className="relative mx-auto mt-20 flex h-[340px] max-w-4xl items-center justify-center">
            {[ABOUT_TILES[0], ABOUT_TILES[2], ABOUT_TILES[1]].map((t) => (
              <FanCard key={t.title} progress={progress} rotate={t.fan.rotate} x={t.fan.x} y={t.fan.y} className="absolute">
                <AboutTile t={t} />
              </FanCard>
            ))}
          </div>
        ) : (
          <div className="mx-auto mt-16 flex flex-col items-center gap-6 px-5">
            {ABOUT_TILES.map((t, i) => (
              <Reveal key={t.title} delay={i * 0.1}>
                <AboutTile t={t} />
              </Reveal>
            ))}
          </div>
        )}
      </div>

      <Reveal className="mt-14 text-center" y={20}>
        <Link
          to="/app/evaluation"
          className="group inline-flex items-center gap-2 rounded-full border border-black/15 px-5 py-2.5 text-sm font-semibold transition hover:bg-ink-black hover:text-white"
        >
          <RollingText>Inspect temporal evaluation</RollingText>
          <ArrowUpRight className="h-4 w-4 transition duration-500 group-hover:rotate-45" />
        </Link>
      </Reveal>
    </section>
  );
}

function Marquee() {
  const items = Array.from({ length: 6 }, () => 'PREDICTIVE ESCAPE · ORGAN TROPISM · ZERO LEAKAGE');
  return (
    <div className="overflow-hidden bg-white py-6" aria-hidden>
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
        {[...items, ...items].map((t, i) => (
          <span key={i} className="flex items-center gap-10 text-4xl font-semibold tracking-tight text-black/10 sm:text-[62px]">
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
              <Eyebrow>Surveillance Suite</Eyebrow>
            </Reveal>
            <SplitHeading className="mt-5" muted="Six interactive labs" strong="for pathogen intelligence" />
          </div>
          <Reveal as="p" delay={0.2} className="max-w-sm text-[15px] leading-relaxed text-ink-soft">
            Every workspace module is wired directly to our FastAPI ML, Biopython, SciPy ODE, 3Dmol.js &amp; NVIDIA BioNeMo endpoints.
          </Reveal>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {HERO_FEATURES.map((f, i) => (
            <Reveal
              key={f.n}
              as="article"
              delay={i * 0.12}
              y={60}
              className={cn(
                'group relative isolate flex h-[380px] flex-col justify-between overflow-hidden rounded-4xl bg-gradient-to-br p-6 text-white transition-shadow duration-500 hover:shadow-lift',
                f.tone,
              )}
            >
              <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10 transition duration-500 group-hover:scale-125" />
              <div className="pointer-events-none absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-white/5" />
              <div className="flex items-center justify-between">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/20 backdrop-blur">
                  <f.icon className="h-6 w-6" />
                </span>
                <Link
                  to={f.to}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition duration-300 group-hover:rotate-45 group-hover:bg-white group-hover:text-ink"
                  aria-label={`Open ${f.title}`}
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
              <div>
                <p className="text-xs font-semibold text-white/60">{f.n}</p>
                <h3 className="mt-1 text-2xl font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/75">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MORE_FEATURES.map((f, i) => (
            <Reveal key={f.n} delay={(i % 3) * 0.08} y={30}>
              <Link
                to={f.to}
                className="group flex items-center justify-between rounded-3xl bg-card-grey p-5 transition-colors duration-300 hover:bg-white hover:shadow-soft"
              >
                <div className="flex items-center gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-600 shadow-soft">
                    <f.icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-ink/40">{f.n}</p>
                    <p className="text-lg font-medium tracking-tight">{f.title}</p>
                  </div>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white transition duration-500 group-hover:rotate-45 group-hover:bg-ink-black group-hover:text-white">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Engines() {
  return (
    <section id="engines" className="scroll-mt-16 bg-brand-600 px-5 py-20 text-white sm:px-[50px] sm:py-[100px]">
      <div className="mx-auto max-w-[1200px]">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>Core Engines</Eyebrow>
          </Reveal>
          <WordReveal
            as="h2"
            blur
            stagger={0.035}
            className="mx-auto mt-8 block max-w-4xl text-3xl font-semibold leading-tight tracking-tight sm:text-[44px]"
            text="One unified platform connecting protein language models, multi-organ host kinetics, and structural target discovery."
          />
        </div>

        <StackCards
          className="mt-14"
          items={ENGINES.map((r) => (
            <article key={r.title} className="grid gap-3 rounded-[32px] bg-surface p-3 text-ink md:grid-cols-[412px_1fr]">
              <div className={cn('relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-[20px] sm:min-h-[260px] md:min-h-[420px]', r.panel)}>
                <div className="absolute h-60 w-60 rounded-full border border-black/5" />
                <div className="absolute h-40 w-40 rounded-full border border-brand-600/15" />
                <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-white text-brand-600 shadow-lift">
                  <r.icon className="h-10 w-10" />
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-3xl bg-white px-5 py-6 sm:px-6 sm:py-8 md:px-8 md:py-[54px]">
                <h3 className="text-2xl font-semibold tracking-tight sm:text-[34px]">{r.title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{r.role}</p>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink/80">{r.text}</p>
                <p className="mt-5 text-xs text-ink-soft">Verified capabilities</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.chips.map((c) => (
                    <span key={c} className="rounded-full bg-surface px-3 py-1.5 text-xs font-medium">
                      {c}
                    </span>
                  ))}
                </div>
                <div className="mt-6">
                  <Link to={r.cta.to} className="group inline-flex rounded-full bg-ink-black px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-600">
                    <RollingText>{r.cta.label}</RollingText>
                  </Link>
                </div>
              </div>
            </article>
          ))}
        />
      </div>
    </section>
  );
}

function Results() {
  const stats = [
    { v: '0.8329', l: 'VOC temporal holdout AUROC (+0.333 vs random)' },
    { v: '5 Organs', l: 'HPA v24 + GTEx + SciPy coupled ODE twin' },
    { v: '7 / 7', l: 'blind FASTA threats vs decoys separated' },
    { v: '2021-10-31', l: 'strict zero-leakage temporal cutoff' },
  ];
  return (
    <section className="bg-white py-24 sm:py-28">
      <div className="mx-auto max-w-[1200px] px-5">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>Benchmarks</Eyebrow>
          </Reveal>
          <SplitHeading center className="mt-5" muted="Audited accuracy." strong="Zero future leakage." />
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

function WhyUs() {
  return (
    <section className="bg-white pb-24 sm:pb-28">
      <div className="mx-auto max-w-[1000px] px-5">
        <div className="text-center">
          <Reveal y={20}>
            <Eyebrow>Why PATHOSCOPE</Eyebrow>
          </Reveal>
          <SplitHeading center className="mt-5" muted="Mechanistic biology with" strong="rigorous validation" />
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          <Reveal x={-40} y={0} duration={0.6} className="flex min-h-[300px] flex-col justify-between rounded-4xl bg-brand-600 p-7 text-white">
            <span className="w-fit rounded-full bg-ink-black px-3 py-1 text-xs font-semibold">Zero Leakage</span>
            <div>
              <Lock className="mb-4 h-8 w-8 text-white/80" />
              <h3 className="text-3xl font-semibold leading-tight tracking-tight">
                Pre-cutoff
                <br />
                by design
              </h3>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/75">
                Every model, scaler, and PCA component is audited against 2021-10-31 with SHA-256 split proofs and 0 overlap.
              </p>
            </div>
          </Reveal>

          <Reveal x={40} y={0} duration={0.6} delay={0.1} className="flex min-h-[300px] flex-col justify-between rounded-4xl bg-surface p-7">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-soft">Multi-Modal</span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold shadow-soft">ESM2 + ODE</span>
            </div>
            <div>
              <BarChart3 className="mb-4 h-8 w-8 text-brand-600" />
              <h3 className="text-3xl font-semibold leading-tight tracking-tight">
                Real public
                <br />
                datasets
              </h3>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">
                Trained &amp; grounded on EVEscape, Starr 2020 DMS, Bloom Lab, Human Protein Atlas v24, GTEx, RCSB PDB, and NCBI NDARO.
              </p>
            </div>
          </Reveal>

          <div className="md:col-span-2">
            <TiltIn className="grid gap-6 rounded-4xl bg-ink-black p-5 text-white md:grid-cols-[1.1fr_1fr] md:p-6">
              <div className="flex min-h-[260px] flex-col justify-between rounded-3xl bg-[radial-gradient(80%_80%_at_30%_20%,#4569dc,#142645)] p-6">
                <div className="flex items-center justify-between text-xs text-white/70">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                    <Cpu className="h-3.5 w-3.5" /> facebook/esm2_t6_8M_UR50D
                  </span>
                  <span>PDB 6M0J · 6VXX</span>
                </div>
                <div className="space-y-2.5 my-4">
                  {[
                    { dom: 'HR1 (961-975)', motif: 'TLVKQLSSNFGAISS', score: '0.6280' },
                    { dom: 'S2_Linker (991-1005)', motif: 'VQIDRLITGRLQSLQ', score: '0.6224' },
                    { dom: 'FP (796-810)', motif: 'DFGGFNFSQILPDPS', score: '0.5583' },
                  ].map((r) => (
                    <div key={r.dom} className="flex items-center justify-between rounded-2xl bg-black/30 px-3.5 py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-white">{r.dom}</p>
                        <p className="font-mono text-[11px] text-brand-200">{r.motif}</p>
                      </div>
                      <span className="rounded-full bg-emerald-400/20 px-2.5 py-1 font-semibold text-emerald-300">{r.score}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-white/60">Conserved Low-Escape Vulnerability Targets</p>
              </div>
              <div className="flex flex-col justify-center gap-4 md:pr-6">
                <span className="text-xs font-medium text-white/50">Structural &amp; Therapeutic Insight</span>
                <h3 className="text-3xl font-semibold leading-tight tracking-tight">From sequence to druggable 3D targets</h3>
                <p className="text-sm leading-relaxed text-white/70">
                  Go beyond single-variant risk scores—pinpoint mutation-intolerant Spike regions, plan orthogonal cocktails, and dock ligands directly in 3Dmol.js.
                </p>
                <ul className="space-y-2 text-sm text-white/80">
                  {['Interactive 3Dmol.js escape & conservation coloring', 'Optional NVIDIA BioNeMo DiffDock + GenMol', 'Dual SQLite + Supabase 9-table persistence'].map((x) => (
                    <li key={x} className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-brand-300" /> {x}
                    </li>
                  ))}
                </ul>
                <div>
                  <PillCta to="/app/targets">Open 3Dmol &amp; BioNeMo Lab</PillCta>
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
          <Eyebrow>Workflow</Eyebrow>
        </Reveal>
        <div ref={ref} className="relative mt-12 grid gap-10 md:grid-cols-3">
          <div className="absolute left-0 right-0 top-6 hidden h-px bg-black/10 md:block" />
          <motion.div className="absolute left-0 right-0 top-6 hidden h-px origin-left bg-brand-600 md:block" style={{ scaleX: progress }} />
          {STEPS.map((s, i) => (
            <Reveal key={s.title} y={18} duration={0.65} ease={EASE_OUT} delay={[0.08, 0.34, 0.6][i]} className="relative">
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-black/10 bg-white text-sm font-semibold shadow-soft">
                0{i + 1}
              </span>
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
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                  onClick={() => setOpen(isOpen ? -1 : i)}
                  aria-expanded={isOpen}
                >
                  <span className="text-lg font-medium tracking-tight">{f.q}</span>
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition duration-300',
                      isOpen ? 'rotate-180 bg-brand-600 text-white' : 'bg-surface',
                    )}
                  >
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
        <Reveal
          scale={0.94}
          y={60}
          duration={0.7}
          ease={EASE_OUT}
          className="relative isolate overflow-hidden rounded-5xl bg-brand-950 px-6 py-20 text-center text-white sm:py-28"
        >
          <Parallax className="!absolute inset-0 -z-10" distance={60}>
            <div className="absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,#4569dc_0%,#142645_80%)]" />
          </Parallax>
          <div className="absolute -left-20 bottom-0 -z-10 h-72 w-72 animate-pulse rounded-full bg-sky-400/20 blur-3xl" />
          <div className="absolute -right-10 top-10 -z-10 h-60 w-60 rounded-full bg-white/10 blur-2xl" />
          <SpinBadge text="MED-02 · PATHOSCOPE" className="absolute left-6 top-6 hidden text-white/80 md:flex">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-700">
              <Sparkles className="h-5 w-5" />
            </span>
          </SpinBadge>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-6xl">
            <WordReveal text="Pathogen intelligence" blur />
            <br />
            <WordReveal text="redefined" className="text-white/50" blur delay={0.25} />
          </h2>
          <Reveal as="p" delay={0.3} y={20} className="mx-auto mt-5 max-w-lg text-[15px] text-white/80">
            Test blind FASTA mixtures, explore the 3D Human Organ Digital Twin, and inspect zero-leakage temporal validation in real time.
          </Reveal>
          <Reveal delay={0.45} y={0} scale={0.6} className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              to="/app/sequences"
              className="group inline-flex items-center gap-3 rounded-full bg-brand-600 py-1.5 pl-5 pr-1.5 text-sm font-semibold transition hover:bg-brand-500"
            >
              <RollingText>Launch Sequence Lab</RollingText>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-ink transition duration-500 group-hover:-rotate-45">
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
            <Link
              to="/app/tropism"
              className="group inline-flex items-center rounded-full px-5 py-3 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/10"
            >
              <RollingText>Explore 3D Organ Twin</RollingText>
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
          <WordReveal
            as="p"
            blur
            className="block max-w-md text-3xl font-semibold leading-tight tracking-tight"
            mutedClassName="text-white/50"
            text="Faster variant triage,"
            muted="mechanistic organ insight."
          />
          <Link
            to="/app"
            className="group mt-8 inline-flex rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-white/50 transition hover:bg-white hover:text-brand-700"
          >
            <RollingText>Open PATHOSCOPE Workspace</RollingText>
          </Link>
        </div>
        <div>
          <p className="text-xs text-white/60">Workspace</p>
          <ul className="mt-4 space-y-2.5 text-[15px] font-medium">
            <li>
              <Link to="/app" className="hover:underline">
                Overview Dashboard
              </Link>
            </li>
            <li>
              <Link to="/app/sequences" className="hover:underline">
                Sequence Lab
              </Link>
            </li>
            <li>
              <Link to="/app/tropism" className="hover:underline">
                3D Organ Twin
              </Link>
            </li>
            <li>
              <Link to="/app/simulation" className="hover:underline">
                Coupled ODE Simulator
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="text-xs text-white/60">Targets &amp; Validation</p>
          <ul className="mt-4 space-y-2.5 text-[15px] font-medium">
            <li>
              <Link to="/app/targets" className="hover:underline">
                3Dmol &amp; BioNeMo NIM
              </Link>
            </li>
            <li>
              <Link to="/app/evaluation" className="hover:underline">
                Zero-Leakage Audit
              </Link>
            </li>
            <li>
              <Link to="/app/evaluation" className="hover:underline">
                EVAL_REPORT.md
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="pointer-events-none select-none overflow-hidden px-2 text-center" aria-hidden>
        <Reveal
          as="p"
          y={160}
          duration={1}
          ease={EASE_OUT}
          amount={0.1}
          className="bg-gradient-to-b from-white/70 to-white/0 bg-clip-text text-[17vw] font-semibold leading-[0.82] tracking-tighter text-transparent"
        >
          Pathoscope
        </Reveal>
      </div>
      <div className="mx-auto flex max-w-[1200px] flex-col justify-between gap-2 border-t border-white/15 px-5 py-5 text-xs text-white/60 sm:flex-row">
        <span>© {new Date().getFullYear()} Vyomara Technologies · YCCE HackKumbh 2026 (MED-02)</span>
        <span>Built with ESM2, Biopython, SciPy, Three.js &amp; 3Dmol.js</span>
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white">
      <Navbar />
      <main>
        <Hero />
        <About />
        <Marquee />
        <Features />
        <Engines />
        <Results />
        <WhyUs />
        <HowItWorks />
        <Faq />
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}
