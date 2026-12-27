import { asciiDigits } from "@/lib/money";

/** Search in a money list: part of a name, note or TrxID, or the start of the amount, in Bangla or English digits. */
export function matchesEntry(
  query: string,
  texts: (string | null | undefined)[],
  poisha: number,
): boolean {
  const q = asciiDigits(query.trim().toLowerCase());
  if (!q) return true;
  if (texts.some((t) => t && asciiDigits(t.toLowerCase()).includes(q)))
    return true;
  const amount = q.replace(/[৳,\s]/g, "");
  return (
    /^\d+(\.\d*)?$/.test(amount) && (poisha / 100).toFixed(2).startsWith(amount)
  );
}
