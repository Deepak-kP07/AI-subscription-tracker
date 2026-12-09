import { formatInTimeZone } from "date-fns-tz";

// All display is IST. IST has no DST, so the offset is a constant; compute.ts
// relies on this to do week arithmetic without depending on the runtime TZ.
export const TZ = "Asia/Kolkata";
export const IST_OFFSET_MS = 330 * 60_000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** "HH:MM" or "HH:MM:SS" → minutes after midnight, or null if malformed. */
export function parseTimeOfDay(t: string | null): number | null {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Today's calendar date in IST as UTC-midnight milliseconds. */
export function istDayStartMs(now: Date): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
}

/** YYYY-MM-DD → UTC-midnight milliseconds, or null. */
export function dateOnlyMs(d: string | null): number | null {
  if (!d) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function todayIstIso(now: Date = new Date()): string {
  return new Date(istDayStartMs(now)).toISOString().slice(0, 10);
}

/** YYYY-MM-DD → DD/MM/YYYY */
export function formatDate(d: string | null): string {
  if (!d) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}

/** Timestamp → "23/10/2026, 4:05 PM" in IST */
export function formatDateTime(iso: string | Date): string {
  return formatInTimeZone(iso, TZ, "dd/MM/yyyy, h:mm a");
}

/** Timestamp → "4:05 PM" in IST */
export function formatTime(iso: string | Date): string {
  return formatInTimeZone(iso, TZ, "h:mm a");
}

/** Timestamp → "Mon 4:05 PM" in IST */
export function formatWeekdayTime(iso: string | Date): string {
  return formatInTimeZone(iso, TZ, "EEE h:mm a");
}

/** minutes after midnight → "12:30 AM" */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** weekday + "00:30:00" → "Mon 12:30 AM" */
export function formatResetSchedule(weekday: number | null, time: string | null): string | null {
  const minutes = parseTimeOfDay(time);
  if (weekday === null || minutes === null) return null;
  return `${WEEKDAYS[weekday]} ${formatMinutes(minutes)}`;
}

/** 101_000_000 → "1d 4h"; 15_000_000 → "4h 10m"; 600_000 → "10m" */
export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / MINUTE));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** "just now", "5m ago", "3h ago", "2d ago" */
export function formatRelative(iso: string | Date, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(iso).getTime();
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  return `${Math.floor(diff / DAY)}d ago`;
}
