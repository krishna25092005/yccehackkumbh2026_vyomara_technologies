import { lazy, Suspense } from 'react';
import { cn } from '@/lib/cn';
import type { HumanTwinProps } from './HumanTwinCanvas';

// Three.js is large, so it loads only when a page shows the body.
const HumanTwinCanvas = lazy(() => import('./HumanTwinCanvas'));

interface Props extends HumanTwinProps {
  label: string;
  className?: string;
}

/** The interactive 3D human body. */
export function HumanTwin({ label, className, ...view }: Props) {
  return (
    <div role="region" aria-label={label} className={cn('w-full overflow-hidden rounded-2xl bg-gradient-to-b from-surface-2 to-brand-50', className)}>
      <Suspense fallback={<div className="grid h-full place-items-center text-xs text-ink-soft">Preparing 3D view</div>}>
        <HumanTwinCanvas {...view} />
      </Suspense>
    </div>
  );
}
