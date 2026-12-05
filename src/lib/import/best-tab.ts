import { detect } from "@/lib/import/detect";
import type { Tab } from "@/lib/import/read";

/** How much a tab looks like a mess month: the most rows found wins. */
export function bestTab(tabs: Tab[], wanted: string | null) {
  const scored = tabs.map((tab) => {
    const found = detect(tab.grid);
    const score =
      found.meals.length +
      found.deposits.length +
      found.bazar.length +
      found.bills.length * 5;
    return { tab, found, score };
  });
  return (
    scored.find((s) => s.tab.name === wanted && s.found.month) ??
    scored.filter((s) => s.found.month).sort((a, b) => b.score - a.score)[0]
  );
}
