const DAY_MS = 24 * 60 * 60 * 1000;

/** Normalise to 00:00:00.000 UTC of the same calendar date. Dates in this API are calendar dates in UTC. */
export function startOfDayUTC(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function addHours(d: Date, hours: number): Date {
  return new Date(d.getTime() + hours * 60 * 60 * 1000);
}

/** ISO week start (Monday 00:00 UTC) for the week containing `d`. Timesheets are grouped by this. */
export function weekStartUTC(d: Date): Date {
  const day = startOfDayUTC(d);
  const dow = (day.getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDayUTC(b).getTime() - startOfDayUTC(a).getTime()) / DAY_MS);
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of calendar days from `from` to `to`. */
export function eachDay(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  for (let cur = startOfDayUTC(from); cur <= startOfDayUTC(to); cur = addDays(cur, 1)) out.push(cur);
  return out;
}

/** Count working days (org working days, 1=Mon..7=Sun) in [from, to], excluding listed holidays. */
export function workingDaysBetween(from: Date, to: Date, workingDays: number[], holidays: Date[] = []): number {
  const holidaySet = new Set(holidays.map((h) => isoDate(h)));
  return eachDay(from, to).filter((d) => {
    const isoDow = ((d.getUTCDay() + 6) % 7) + 1;
    return workingDays.includes(isoDow) && !holidaySet.has(isoDate(d));
  }).length;
}

export function quarterOf(d: Date): string {
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}
