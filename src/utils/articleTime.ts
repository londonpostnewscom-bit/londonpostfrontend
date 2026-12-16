import { parseArticleDate } from './articleBuckets';

// "Updated" labels only appear for edits made on/after this date.
const UPDATED_LABEL_FROM = new Date('2026-10-31T00:00:00');
const UPDATE_GRACE_MINUTES = 10;
const DAY = 86400000;

const pad = (n: number) => String(n).padStart(2, '0');
const clock24 = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`; // 00:00–23:59
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const dayLabel = (d: Date, now: Date) => (sameDay(d, now) ? 'Today' : fmtDate(d));

// The date the editor typed (ms), ignoring mistyped far-future years.
function typedDay(a: any): number {
  let t = a?.dateValue ? new Date(a.dateValue).getTime() : NaN;
  if (isNaN(t) || new Date(t).getFullYear() > new Date().getFullYear() + 1) {
    const p = parseArticleDate(a?.date);
    t = p ? p.getTime() : NaN;
  }
  return t;
}

// "HH:MM" of upload time, only when it matches the typed date (±1 day),
// so back-dated imports never show a misleading time.
export function articleClock(a: any): string {
  const c = a?.createdAt ? new Date(a.createdAt) : null;
  if (!c || isNaN(c.getTime())) return '';
  const t = typedDay(a);
  if (isNaN(t) || Math.abs(Math.floor(c.getTime() / DAY) - Math.floor(t / DAY)) > 1) return '';
  return clock24(c);
}

// For cards: "Oct 26,2026 · 12:28" (or just the typed date for old articles).
export function displayDate(a: any): string {
  const base = a?.date || '';
  const clock = articleClock(a);
  return base && clock ? `${base} · ${clock}` : base;
}

// Newest first: by day, then by upload time within the same day.
export function newestFirst(x: any, y: any): number {
  const dx = typedDay(x), dy = typedDay(y);
  const fx = isNaN(dx) ? -Infinity : Math.floor(dx / DAY);
  const fy = isNaN(dy) ? -Infinity : Math.floor(dy / DAY);
  if (fx !== fy) return fy > fx ? 1 : -1;
  const cx = new Date(x?.createdAt).getTime() || 0;
  const cy = new Date(y?.createdAt).getTime() || 0;
  return cy - cx;
}

// Article page byline.
export function formatArticleTimes(article: any): { published: string; updated: string } {
  const created = article?.createdAt ? new Date(article.createdAt) : null;
  const clock = articleClock(article);
  const now = new Date();
  const published = created && clock ? `${dayLabel(created, now)}, ${clock}` : (article?.date || '');

  let updated = '';
  const upd = article?.updatedAt ? new Date(article.updatedAt) : null;
  if (created && upd && !isNaN(created.getTime()) && !isNaN(upd.getTime()) &&
      upd >= UPDATED_LABEL_FROM &&
      (upd.getTime() - created.getTime()) / 60000 > UPDATE_GRACE_MINUTES) {
    updated = sameDay(upd, created)
      ? `Updated at ${clock24(upd)}`
      : `Updated ${dayLabel(upd, now)}, ${clock24(upd)}`;
  }
  return { published, updated };
}
