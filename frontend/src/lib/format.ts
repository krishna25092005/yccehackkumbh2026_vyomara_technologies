export const DEFAULT_TZ = 'Asia/Kolkata';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const money = (paise: number | null | undefined) => inr.format((Number(paise) || 0) / 100);
export const toPaise = (rupees: number | string) => Math.round(Number(rupees || 0) * 100);

export function fmtDate(iso?: string | null, tz = DEFAULT_TZ) {
  if (!iso) return '—';
  const d = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: iso.length === 10 ? undefined : tz }).format(d);
}

export function fmtTime(iso?: string | null, tz = DEFAULT_TZ) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(iso));
}

export function fmtDateTime(iso?: string | null, tz = DEFAULT_TZ) {
  if (!iso) return '—';
  return `${fmtDate(iso, tz)}, ${fmtTime(iso, tz)}`;
}

/** YYYY-MM-DD for "today" in a timezone. */
export function todayISO(tz = DEFAULT_TZ, offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function addDays(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function ageFrom(dob?: string | null) {
  if (!dob) return null;
  const diff = Date.now() - new Date(dob).getTime();
  return Math.floor(diff / (365.25 * 86400_000));
}

export const titleCase = (s?: string | null) => (s ?? '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const initials = (name?: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
