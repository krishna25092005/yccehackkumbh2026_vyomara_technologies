interface Reserved3DSlotProps {
  slotId: string;
  label: string;
  className?: string;
}

/**
 * Intentionally empty container reserving exact layout dimensions where
 * 3D anatomical or molecular models will be mounted later.
 */
export function Reserved3DSlot({ slotId, label, className = '' }: Reserved3DSlotProps) {
  return (
    <div
      data-reserved-3d-slot={slotId}
      aria-label={label}
      className={`w-full rounded-2xl border border-dashed border-slate-300 bg-surface-2 ${className}`}
    />
  );
}
