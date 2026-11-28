// Matches how a sheet writes people ("tanvir", "Habib vai", "sajid") to the mess's members ("Tanveer",
// "Adv Habib", "Sajed"). Pure. Saved aliases win; then exact, then close spellings. Unsure → left for the manager.

export type MemberRef = { id: string; name: string };

// Words that don't tell people apart: titles and kinship terms people add in a mess sheet.
const FILLER = new Set([
  "vai",
  "bhai",
  "bhaiya",
  "vi",
  "bai",
  "bro",
  "apu",
  "apa",
  "da",
  "dada",
  "sir",
  "adv",
  "advocate",
  "mr",
  "md",
  "mohammad",
  "mohammed",
  "ভাই",
  "ভাইয়া",
  "আপু",
  "অ্যাড",
]);

/** "Habib vai" → "habib", "Adv. Habib" → "habib", "TANVIR " → "tanvir". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word && !FILLER.has(word))
    .join(" ");
}

/** Edit distance (insertions, deletions, substitutions). */
function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return prev[b.length];
}

/**
 * For each sheet spelling, the member it most likely means, or null when unsure (no close name, or two
 * members equally close). `aliases`: saved spellings (nameKey → member id) from earlier imports.
 */
export function matchNames(
  spellings: string[],
  members: MemberRef[],
  aliases: Record<string, string> = {},
): Record<string, string | null> {
  const keyed = members.map((m) => ({ id: m.id, key: nameKey(m.name) }));
  const result: Record<string, string | null> = {};
  for (const spelling of spellings) {
    const key = nameKey(spelling);
    if (!key) {
      result[spelling] = null;
      continue;
    }
    const saved = aliases[key];
    if (saved && members.some((m) => m.id === saved)) {
      result[spelling] = saved;
      continue;
    }
    const exact = keyed.filter((m) => m.key === key);
    if (exact.length === 1) {
      result[spelling] = exact[0].id;
      continue;
    }
    // One name contains the other as a word: "habib" in "adv habib hasan".
    const word = keyed.filter(
      (m) =>
        ` ${m.key} `.includes(` ${key} `) || ` ${key} `.includes(` ${m.key} `),
    );
    if (word.length === 1) {
      result[spelling] = word[0].id;
      continue;
    }
    // Close spelling: within 1 edit for short names, 2 for longer ones; must be the only closest.
    const allowed = key.length <= 4 ? 1 : 2;
    const scored = keyed
      .map((m) => ({
        id: m.id,
        d: Math.min(
          distance(key, m.key),
          ...m.key.split(" ").map((part) => distance(key, part)),
        ),
      }))
      .filter((m) => m.d <= allowed)
      .sort((a, b) => a.d - b.d);
    result[spelling] =
      scored.length > 0 && (scored.length === 1 || scored[0].d < scored[1].d)
        ? scored[0].id
        : null;
  }
  return result;
}
