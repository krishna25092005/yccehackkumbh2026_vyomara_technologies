export function initials(name?: string | null): string {
  const clean = (name || 'Researcher').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function pct(val: number, digits = 1): string {
  return `${(val * 100).toFixed(digits)}%`;
}

export function num(val: number | null | undefined, digits = 3): string {
  if (val == null || Number.isNaN(val)) return '—';
  return val.toFixed(digits);
}

export function shortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function pathogenLabel(key: string): string {
  const map: Record<string, string> = {
    sars_cov_2_spike: 'SARS-CoV-2 Spike',
    influenza: 'Influenza A (H1N1 HA)',
    nipah: 'Nipah Virus (G)',
    lassa: 'Lassa Virus (GPC)',
    bacterial_amr: 'Bacterial AMR (NDARO)',
    unmatched: 'Unmatched',
  };
  return map[key] || key;
}
