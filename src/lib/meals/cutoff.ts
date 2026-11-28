// Meal lock times. Asia/Dhaka is UTC+6 all year (no daylight saving), so a fixed offset is exact.
// The database enforces the same rule (private.guard_meal_update); this copy drives the UI.

export type Meal = "breakfast" | "dinner";
export type Cutoffs = { breakfast: string; dinner: string }; // "HH:MM" or "HH:MM:SS"

const DHAKA = "+06:00";

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Breakfast locks the evening before at its cutoff; dinner locks the same day. */
export function lockTime(date: string, meal: Meal, cutoffs: Cutoffs): Date {
  const day = meal === "breakfast" ? addDays(date, -1) : date;
  return new Date(`${day}T${cutoffs[meal].slice(0, 5)}:00${DHAKA}`);
}

export function isLocked(
  date: string,
  meal: Meal,
  cutoffs: Cutoffs,
  now: Date,
): boolean {
  return now.getTime() >= lockTime(date, meal, cutoffs).getTime();
}

export function dhakaDate(now: Date): string {
  return new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
}

/** The first day (from today) whose `meal` members can still change. */
export function nextOpenDate(meal: Meal, cutoffs: Cutoffs, now: Date): string {
  let date = dhakaDate(now);
  while (isLocked(date, meal, cutoffs, now)) date = addDays(date, 1);
  return date;
}
