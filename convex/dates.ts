// Date helpers shared by the bill mutations and the reminder cron. All bill
// dates are YYYY-MM-DD strings in Philippine time — single-user app, so the
// timezone is a constant rather than per-user state.
export const PH_UTC_OFFSET_HOURS = 8;

// Due date for a bill in a given month. A dueDay past the end of the month
// clamps to its last day (dueDay 31 in September → Sep 30). month0 is 0-based.
export function dueDateIso(year: number, month0: number, dueDay: number): string {
  const last = new Date(year, month0 + 1, 0).getDate();
  const clamped = Math.min(dueDay, last);
  return `${year}-${String(month0 + 1).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

export function phTodayIso(nowMs: number): string {
  return new Date(nowMs + PH_UTC_OFFSET_HOURS * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// "Fri, Aug 14" — for the 3-days-out reminder body.
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
