"use client";

import { House, Soup, Users, Wallet, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { AddSheet } from "@/components/add-sheet";
import { SearchButton, SearchHost } from "@/components/search";
import { Link, usePathname } from "@/i18n/navigation";

type Destination = {
  href: string;
  key: "today" | "meals" | "money" | "mess";
  icon: LucideIcon;
};

const left: Destination[] = [
  { href: "/today", key: "today", icon: House },
  { href: "/meals", key: "meals", icon: Soup },
];
const right: Destination[] = [
  { href: "/money", key: "money", icon: Wallet },
  { href: "/mess", key: "mess", icon: Users },
];

/** The dock with the current page highlighted. Reads the URL, so the layout wraps it in <Suspense>. */
export function AppDock() {
  return <DockList pathname={usePathname()} />;
}

/** The dock itself; with no pathname (the Suspense fallback) nothing is highlighted. */
export function DockList({ pathname = "" }: { pathname?: string }) {
  const t = useTranslations("dock");

  const item = ({ href, key, icon: Icon }: Destination) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <li key={key}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className="flex h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[12px] font-medium text-ink-muted transition-colors duration-200 hover:text-ink aria-[current=page]:bg-night aria-[current=page]:text-on-night lg:h-11 lg:flex-row lg:gap-2 lg:px-4 lg:text-[15px]"
        >
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
          {t(key)}
        </Link>
      </li>
    );
  };

  return (
    <nav
      aria-label={t("label")}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(12px+env(safe-area-inset-bottom))] lg:top-5 lg:bottom-auto lg:pb-0 print:hidden"
    >
      <ul className="pointer-events-auto flex items-center gap-1 rounded-full border border-line/80 bg-surface/85 p-1.5 shadow-raised backdrop-blur-xl">
        {left.map(item)}
        <li className="lg:order-last lg:ml-1">
          <AddSheet />
        </li>
        <li className="hidden lg:order-last lg:block">
          <SearchButton />
        </li>
        {right.map(item)}
      </ul>
      <SearchHost />
    </nav>
  );
}
