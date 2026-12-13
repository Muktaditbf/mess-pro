"use client";

import {
  History,
  House,
  Soup,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { AddSheet } from "@/components/add-sheet";
import { SearchHost } from "@/components/search";
import { Link, usePathname } from "@/i18n/navigation";

type Destination = {
  href: string;
  /** The section it lights up for, when that's wider than where it goes. */
  section?: string;
  key: "today" | "meals" | "money" | "mess" | "activity";
  icon: LucideIcon;
};

const destinations: Destination[] = [
  { href: "/today", key: "today", icon: House },
  // Meals opens the month sheet (the owner's wish, 2026-12-13); My meals is one tap away there.
  { href: "/meals/sheet", section: "/meals", key: "meals", icon: Soup },
  { href: "/money", key: "money", icon: Wallet },
  { href: "/mess", key: "mess", icon: Users },
  { href: "/mess/activity", key: "activity", icon: History },
];

/** The page a path belongs to: the longest matching destination, so /mess/activity is Activity, not Mess. */
function activeDestination(pathname: string) {
  const root = (d: Destination) => d.section ?? d.href;
  return destinations
    .filter((d) => pathname === root(d) || pathname.startsWith(`${root(d)}/`))
    .sort((a, b) => root(b).length - root(a).length)[0]?.key;
}

/** The dock with the current page highlighted. Reads the URL, so the layout wraps it in <Suspense>. */
export function AppDock() {
  return <DockList pathname={usePathname()} />;
}

/**
 * One floating dock (the owner's recording, 2026-12-12): at the bottom on phones and tablets, at the top on laptops
 * (the owner's wish). Icons only; the current page grows into a pill with its name; the round + sits beside it. With no pathname (the Suspense
 * fallback) nothing is highlighted.
 */
export function DockList({ pathname = "" }: { pathname?: string }) {
  const t = useTranslations("dock");
  const active = activeDestination(pathname);

  return (
    <nav
      aria-label={t("label")}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-2.5 px-3 pb-[calc(14px+env(safe-area-inset-bottom))] lg:top-5 lg:bottom-auto lg:pb-0 print:hidden"
    >
      {/* A soft blur behind the dock, fading away from the screen edge, so busy content under it stays calm. */}
      <span
        aria-hidden
        className="absolute inset-x-0 -top-6 bottom-0 -z-10 bg-paper/30 [mask-image:linear-gradient(to_top,black_55%,transparent)] backdrop-blur-md lg:-top-5 lg:-bottom-6 lg:[mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
      />
      <ul className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-line/80 bg-surface/85 p-1.5 shadow-raised backdrop-blur-xl">
        {destinations.map(({ href, key, icon: Icon }) => {
          const current = key === active;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-label={t(key)}
                title={t(key)}
                aria-current={current ? "page" : undefined}
                className="group flex h-11 min-w-11 items-center justify-center rounded-full px-2.5 text-ink-muted transition-[background-color,color,padding] duration-300 ease-settle hover:text-ink aria-[current=page]:bg-tone aria-[current=page]:pr-4 aria-[current=page]:pl-3 aria-[current=page]:text-on-tone aria-[current=page]:shadow-[0_6px_16px_var(--tone-glow)] motion-reduce:transition-none sm:h-12"
              >
                <Icon
                  className="size-5 shrink-0"
                  strokeWidth={current ? 2 : 1.75}
                  aria-hidden
                />
                <span
                  aria-hidden
                  className="max-w-0 overflow-hidden text-[14px] font-semibold whitespace-nowrap opacity-0 transition-[max-width,opacity,margin] duration-300 ease-settle group-aria-[current=page]:ml-2 group-aria-[current=page]:max-w-32 group-aria-[current=page]:opacity-100 motion-reduce:transition-none sm:text-[15px]"
                >
                  {t(key)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="pointer-events-auto">
        <AddSheet />
      </div>
      <SearchHost />
    </nav>
  );
}
