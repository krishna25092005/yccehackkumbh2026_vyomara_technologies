/**
 * Motion primitives that recreate the Dentora template's Framer effects:
 * fade-up reveals, word-by-word text reveals, rolling-text buttons, scroll fan-out,
 * stacking cards, 3D tilt-in and a spinning badge. All honour prefers-reduced-motion.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { cn } from '@/lib/cn';

// Easing curves taken from the template.
export const EASE_STANDARD = [0.44, 0, 0.56, 1] as const;
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const SPRING = { type: 'spring', stiffness: 180, damping: 30, mass: 1 } as const;

/** Fade + slide in once when scrolled into view (template default: y 40, 0.45s). */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 40,
  x = 0,
  scale = 1,
  duration = 0.45,
  ease = EASE_STANDARD,
  as = 'div',
  amount = 0.25,
  style,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  x?: number;
  scale?: number;
  duration?: number;
  ease?: readonly number[];
  as?: 'div' | 'section' | 'li' | 'article' | 'span' | 'p' | 'h2' | 'h3';
  amount?: number;
  style?: CSSProperties;
}) {
  const reduce = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  return (
    <Tag
      className={className}
      style={style}
      initial={reduce ? false : { opacity: 0, y, x, scale }}
      whileInView={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{ duration, delay, ease: ease as [number, number, number, number] }}
    >
      {children}
    </Tag>
  );
}

/**
 * Word-by-word reveal. Pass plain text; use `muted` for a trailing grey part (split headings).
 * `blur` adds the template's blur(10px) → sharp variant.
 */
export function WordReveal({
  text,
  muted,
  className,
  mutedClassName = 'text-ink/40',
  blur = false,
  delay = 0,
  stagger = 0.045,
  as = 'span',
  onLoad = false,
}: {
  text: string;
  muted?: string;
  className?: string;
  mutedClassName?: string;
  blur?: boolean;
  delay?: number;
  stagger?: number;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
  /** Animate on mount instead of when scrolled into view (hero). */
  onLoad?: boolean;
}) {
  const reduce = useReducedMotion();
  const words = text.split(' ').map((w) => ({ w, muted: false }));
  const mutedWords = muted ? muted.split(' ').map((w) => ({ w, muted: true })) : [];
  const all = [...words, ...mutedWords];
  const Tag = motion[as] as typeof motion.span;
  const hidden = { opacity: 0, y: 10, filter: blur ? 'blur(10px)' : 'blur(0px)' };
  const shown = { opacity: 1, y: 0, filter: 'blur(0px)' };
  return (
    <Tag
      className={className}
      initial={reduce ? false : 'hidden'}
      {...(onLoad ? { animate: 'shown' } : { whileInView: 'shown', viewport: { once: true, amount: 0.5 } })}
      transition={{ staggerChildren: stagger, delayChildren: delay }}
      aria-label={muted ? `${text} ${muted}` : text}
    >
      {all.map((t, i) => (
        <span key={i} aria-hidden className="inline-block whitespace-pre">
          <motion.span
            className={cn('inline-block', t.muted && mutedClassName)}
            variants={{ hidden, shown }}
            transition={blur ? { type: 'spring', stiffness: 200, damping: 40 } : { duration: 0.5, ease: EASE_OUT as unknown as [number, number, number, number] }}
          >
            {t.w}
          </motion.span>
          {i < all.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}

/** Text that rolls up on hover (the template's duplicated-label buttons). Parent needs `group`. */
export function RollingText({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('relative inline-flex overflow-hidden', className)}>
      <span className="block transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-full">{children}</span>
      <span aria-hidden className="absolute inset-0 block translate-y-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0">
        {children}
      </span>
    </span>
  );
}

/** Scroll progress of an element through the viewport, 0 → 1. */
export function useElementProgress(offset: ['start end' | 'start start' | 'start center' | string, string] = ['start end', 'center center']) {
  const ref = useRef<HTMLDivElement>(null);
  // motion's offset type is a template-literal union; our strings are valid at runtime.
  const { scrollYProgress } = useScroll({ target: ref, offset: offset as never });
  return { ref, progress: scrollYProgress };
}

/** A card whose transform is driven by a shared scroll progress (used for the About fan-out). */
export function FanCard({
  progress,
  rotate,
  x,
  y,
  className,
  children,
}: {
  progress: MotionValue<number>;
  rotate: number;
  x: number;
  y: number;
  className?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const r = useTransform(progress, [0, 1], [0, rotate]);
  const tx = useTransform(progress, [0, 1], [0, x]);
  const ty = useTransform(progress, [0, 1], [0, y]);
  return (
    <motion.div className={className} style={reduce ? { rotate, x, y } : { rotate: r, x: tx, y: ty }}>
      {children}
    </motion.div>
  );
}

/**
 * Stacking cards (template "doctor cards"): every card sticks near the top, the next one slides over it,
 * and the cards underneath shrink and tilt back as the stack grows.
 * All cards share one tall container — sticky only works when the parent is taller than the card.
 */
export function StackCards({ items, top = 100, gap = 56, className }: { items: ReactNode[]; top?: number; gap?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // Template: every card is sticky at the same top with a 56px gap; no extra scroll slots between cards.
  const { scrollYProgress } = useScroll({ target: ref, offset: [`start ${top}px`, `end ${top}px`] as never });
  return (
    <div ref={ref} className={cn('relative', className)}>
      {items.map((item, i) => (
        <StackItem key={i} i={i} n={items.length} progress={scrollYProgress} top={top} gap={i === 0 ? 0 : gap}>
          {item}
        </StackItem>
      ))}
    </div>
  );
}

function StackItem({ children, i, n, progress, top, gap }: { children: ReactNode; i: number; n: number; progress: MotionValue<number>; top: number; gap: number }) {
  const reduce = useReducedMotion();
  const last = i === n - 1;
  // Shrink + tilt while the following card slides over this one.
  const start = i / n;
  const end = (i + 1) / n;
  const scale = useTransform(progress, [start, end], [1, 0.88]);
  const rotate = useTransform(progress, [start, end], [0, -4]);
  const brightness = useTransform(progress, [start, end], [1, 0.85]);
  const filter = useTransform(brightness, (b) => `brightness(${b})`);
  return (
    <div className="sticky" style={{ top, marginTop: gap }}>
      <motion.div style={reduce || last ? undefined : { scale, rotate, filter, transformOrigin: 'center top' }}>{children}</motion.div>
    </div>
  );
}

function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** 3D tilt-in: starts tipped back (rotateX 43°, scale .6) and flattens as it scrolls in. */
export function TiltIn({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.35'] as never });
  // Phones: a gentler tilt and no upward pull, otherwise the card slides over the content above it.
  const narrow = useMediaQuery('(max-width: 767px)');
  const rotateX = useTransform(scrollYProgress, [0, 1], [narrow ? 20 : 43, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [narrow ? 0.85 : 0.6, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [narrow ? 0 : -136, 0]);
  const opacity = useTransform(scrollYProgress, [0, 1], [0.5, 1]);
  return (
    <div ref={ref} style={{ perspective: 1200 }}>
      <motion.div className={className} style={reduce ? {} : { rotateX, scale, y, opacity, transformOrigin: 'center top' }}>
        {children}
      </motion.div>
    </div>
  );
}

/** Soft parallax for background media. */
export function Parallax({ children, className, distance = 80 }: { children: ReactNode; className?: string; distance?: number }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] as never });
  const y = useTransform(scrollYProgress, [0, 1], [-distance, distance]);
  return (
    <div ref={ref} className={cn('relative overflow-hidden', className)}>
      <motion.div className="absolute inset-x-0" style={{ top: -distance, bottom: -distance, ...(reduce ? {} : { y }) }}>
        {children}
      </motion.div>
    </div>
  );
}

/** Circular text badge that spins forever (template's rotate-360 loop). */
export function SpinBadge({ text, children, className }: { text: string; children?: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const chars = `${text} • ${text} • `;
  return (
    <div className={cn('relative flex h-28 w-28 items-center justify-center', className)}>
      <motion.svg
        viewBox="0 0 100 100"
        className="absolute inset-0 h-full w-full"
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ repeat: Infinity, ease: 'linear', duration: 14 }}
        aria-hidden
      >
        <defs>
          <path id="spin-circle" d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0" />
        </defs>
        <text className="fill-current text-[9.5px] font-semibold uppercase tracking-[0.22em]">
          <textPath href="#spin-circle">{chars}</textPath>
        </text>
      </motion.svg>
      {children}
    </div>
  );
}

export { motion };
