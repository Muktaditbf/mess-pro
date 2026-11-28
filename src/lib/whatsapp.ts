// The meal-update message members send to the mess's WhatsApp group (the user's format, 2026-11-25):
//   *Meal Update*
//
//   👤 Arif
//   📅 Date: 29 November
//   🌙 Dinner Off
export type MealUpdate = {
  date: string; // YYYY-MM-DD
  meal: "breakfast" | "dinner";
  value: number; // 0, 0.5, 1
  guests: number;
};

export type MealUpdateWords = {
  title: string; // "Meal Update"
  date: string; // "Date"
  meal: (meal: "breakfast" | "dinner") => string; // "Breakfast" / "সকালের মিল"
  state: (value: number) => string; // "On" / "Off" / "Half"
  guests: (count: number) => string; // "+2 guests"
  day: (isoDate: string) => string; // "29 November"
};

/** One message for one person's changes, grouped by day, in the given words. */
export function mealUpdateText(
  name: string,
  updates: MealUpdate[],
  w: MealUpdateWords,
): string {
  const days = [...new Set(updates.map((u) => u.date))].sort();
  const lines = [`*${w.title}*`, "", `👤 ${name}`];
  for (const day of days) {
    lines.push(`📅 ${w.date}: ${w.day(day)}`);
    for (const u of updates
      .filter((x) => x.date === day)
      .sort((a, b) =>
        a.meal === b.meal ? 0 : a.meal === "breakfast" ? -1 : 1,
      )) {
      const icon = u.meal === "breakfast" ? "☀️" : "🌙";
      lines.push(
        `${icon} ${w.meal(u.meal)} ${w.state(u.value)}${u.guests > 0 ? `, ${w.guests(u.guests)}` : ""}`,
      );
    }
  }
  return lines.join("\n");
}

/**
 * Opens WhatsApp with the message ready; the person picks the mess group (apps can't post into a group).
 * Not wa.me: its redirect turns emoji into "�" (checked 2026-11-26).
 */
export const whatsappShareLink = (text: string) =>
  `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
