"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

type Tab = { href: string; key: string; managers?: true; owner?: true };

// Every page of a section, always visible under the page title (nothing is reachable only through search).
const SECTIONS = {
  meals: [
    { href: "/meals", key: "myMeals" },
    { href: "/meals/sheet", key: "mealSheet" },
  ],
  money: [
    { href: "/money", key: "overview" },
    { href: "/money/deposits", key: "deposits" },
    { href: "/money/costs", key: "costs" },
    { href: "/money/bills", key: "bills" },
    { href: "/money/balances", key: "balances" },
    { href: "/money/statement", key: "statement" },
    { href: "/money/math", key: "math" },
  ],
  mess: [
    { href: "/mess", key: "members" },
    { href: "/mess/activity", key: "activity" },
    { href: "/mess/import", key: "importExport" },
    { href: "/mess/settings", key: "settings", managers: true },
    { href: "/admin", key: "owner", owner: true },
  ],
} satisfies Record<string, Tab[]>;

/**
 * The tab bar of a section (Meals, Money, Mess). Tabs are real links, so the back button and shared links work;
 * the chosen month (?month=) carries over. On a phone the bar scrolls sideways inside itself, never the page.
 */
export function SectionTabs({
  section,
  isManager = false,
  isOwner = false,
}: {
  section: keyof typeof SECTIONS;
  isManager?: boolean;
  /** The app's owner (super admin) also gets the owner page (all messes). */
  isOwner?: boolean;
}) {
  const t = useTranslations("tabs");
  const pathname = usePathname();
  const month = useSearchParams().get("month");
  const tabs = (SECTIONS[section] as Tab[]).filter(
    (tab) => (!tab.managers || isManager) && (!tab.owner || isOwner),
  );
  // The deepest tab that contains this page ("/money/statement/person" → Statement).
  const current = tabs
    .filter(
      (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <nav
      aria-label={t(section)}
      className="-mx-4 [scrollbar-width:none] overflow-x-auto [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-24px),transparent)] px-4 sm:mx-0 sm:[mask-image:none] sm:px-0 print:hidden [&::-webkit-scrollbar]:hidden"
    >
      <ul className="glass flex w-max gap-1 rounded-full border border-line p-1 shadow-raised">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={
                month && /^\d{4}-\d{2}$/.test(month)
                  ? { pathname: tab.href, query: { month } }
                  : tab.href
              }
              aria-current={tab === current ? "page" : undefined}
              className="flex h-10 items-center rounded-full px-4 text-[15px] font-medium whitespace-nowrap text-ink-muted transition-colors duration-200 hover:text-ink aria-[current=page]:bg-tone aria-[current=page]:text-on-tone"
            >
              {t(tab.key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
