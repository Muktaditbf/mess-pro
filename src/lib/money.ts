const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** "০১৭১১" → "01711": Bangla digits become ASCII digits, everything else stays. */
export function asciiDigits(input: string): string {
  return [...input]
    .map((ch) => {
      const i = BANGLA_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("");
}
export const MAX_POISHA = 1_000_000_000; // ৳1 crore, same limit as the database

/** "1,250.50", "১২৫০", "৳ 300" → poisha. Returns null for anything that isn't a positive amount. */
export function parseTaka(input: string): number | null {
  const ascii = asciiDigits(input.trim())
    .replace(/^(৳|tk\.?|taka)\s*/i, "")
    .replace(/[,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(ascii);
  if (!match) return null;
  const poisha =
    Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return poisha > 0 && poisha <= MAX_POISHA ? poisha : null;
}

/** Poisha → plain number text for an input field ("1250.5" → "1250.50"). */
export function takaInputValue(poisha: number): string {
  return poisha % 100 === 0 ? String(poisha / 100) : (poisha / 100).toFixed(2);
}
