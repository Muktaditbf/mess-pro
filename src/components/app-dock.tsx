"use client";

import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { AddSheet } from "@/components/add-sheet";
import {
  ClipboardList,
  LayoutDashboard,
  MessHome,
  TakaCoin,
  Utensils,
} from "@/components/dock-icons";
import { SearchHost } from "@/components/search";
import { Link, usePathname } from "@/i18n/navigation";

type Destination = {
  href: string;
  /** The section it lights up for, when that's wider than where it goes. */
  section?: string;
  key: "today" | "meals" | "money" | "mess" | "activity";
  icon: typeof LayoutDashboard | typeof TakaCoin;
};

const destinations: Destination[] = [
  { href: "/today", key: "today", icon: LayoutDashboard },
  // Meals opens the month sheet (the owner's wish, 2026-12-13); My meals is one tap away there.
  { href: "/meals/sheet", section: "/meals", key: "meals", icon: Utensils },
  { href: "/money", key: "money", icon: TakaCoin },
  { href: "/mess", key: "mess", icon: MessHome },
  { href: "/mess/activity", key: "activity", icon: ClipboardList },
];

/** The page a path belongs to: the longest matching destination, so /mess/activity is Activity, not Mess. */
function activeIndex(pathname: string) {
  const root = (d: Destination) => d.section ?? d.href;
  const best = destinations
    .filter((d) => pathname === root(d) || pathname.startsWith(`${root(d)}/`))
    .sort((a, b) => root(b).length - root(a).length)[0];
  return best ? destinations.indexOf(best) : -1;
}

/** The dock with the current page highlighted. Reads the URL, so the layout wraps it in <Suspense>. */
export function AppDock() {
  return <DockList pathname={usePathname()} />;
}

const useBrowserLayoutEffect =
  typeof window === "undefined" ? () => {} : useLayoutEffect;

/**
 * One floating dock (the owner's recording, 2026-12-12): at the bottom on phones and tablets, at the top on laptops.
 * Icons only; the current page's name shows in the coloured pill, which glides from page to page (styles: ".dock" in
 * globals.css); the round + sits beside it. With no pathname (the Suspense fallback) nothing is highlighted.
 */
export function DockList({ pathname = "" }: { pathname?: string }) {
  const t = useTranslations("dock");
  const active = activeIndex(pathname);
  const name = active < 0 ? "" : t(destinations[active].key);
  const list = useRef<HTMLUListElement>(null);

  // The pill fits the name exactly: measure it, again once the web font has loaded.
  useBrowserLayoutEffect(() => {
    let live = true;
    const fit = () => {
      const label = list.current?.querySelector("[aria-current] span");
      if (live && label)
        list.current?.style.setProperty(
          "--label",
          `${Math.ceil(label.getBoundingClientRect().width) + 14}px`,
        );
    };
    fit();
    void document.fonts?.ready.then(fit);
    return () => {
      live = false;
    };
  }, [name]);

  return (
    <nav
      aria-label={t("label")}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-2 px-2 pb-[calc(14px+env(safe-area-inset-bottom))] sm:gap-2.5 lg:top-5 lg:bottom-auto lg:pb-0 print:hidden"
    >
      {/* A soft blur behind the dock, fading away from the screen edge, so busy content under it stays calm. */}
      <span
        aria-hidden
        className="absolute inset-x-0 -top-6 bottom-0 -z-10 bg-paper/30 [mask-image:linear-gradient(to_top,black_55%,transparent)] backdrop-blur-md lg:-top-5 lg:-bottom-6 lg:[mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
      />
      <ul
        ref={list}
        className="dock pointer-events-auto border border-line/80 bg-surface/85 shadow-raised backdrop-blur-xl"
        style={
          {
            "--i": Math.max(active, 0),
            // A first guess for the server's HTML; measured before the first paint in the browser.
            "--label": name ? `${[...name].length * 8 + 14}px` : "0px",
          } as CSSProperties
        }
      >
        {active >= 0 && <li aria-hidden className="dock-pill" />}
        {destinations.map(({ href, key, icon: Icon }, i) => (
          <li key={key} data-after={(active >= 0 && i > active) || undefined}>
            <Link
              href={href}
              prefetch // the whole page, data included, so the first visit opens at once too
              aria-label={t(key)}
              data-tip={i === active ? undefined : t(key)}
              aria-current={i === active ? "page" : undefined}
            >
              <Icon strokeWidth={i === active ? 2 : 1.75} aria-hidden />
              <span aria-hidden>{t(key)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="pointer-events-auto">
        <AddSheet />
      </div>
      <SearchHost />
    </nav>
  );
}
