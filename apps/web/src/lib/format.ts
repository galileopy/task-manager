// Human-readable "age" of an ISO timestamp, ported from the duplicated ageOf()
// helpers in the vanilla views (inbox/waiting/review used near-identical forms).
export function ageOf(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.floor(ms / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return '1 day';
  if (days < 7) return `${days} days`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 30)}mo`;
}

// Compact age used by the weekly review ("today" or "Nd").
export function ageShort(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'today' : `${days}d`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}
