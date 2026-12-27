"use client";

import { useTranslations } from "next-intl";
import { NotificationsBell } from "@/components/notifications-bell";
import { SearchButton } from "@/components/search";
import { SiteControls } from "@/components/site-controls";

export function PageHeader({
  title,
  subtitle,
  initials,
}: {
  title: string;
  subtitle?: string;
  initials: string;
}) {
  const t = useTranslations("chrome");

  return (
    <>
      {/* Phones: a small title bar once the big title has scrolled away. */}
      <div aria-hidden className="topbar">
        {title}
      </div>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="line-clamp-2 font-heading text-[26px] leading-tight font-bold tracking-tight break-words max-[379px]:text-[21px] sm:text-[30px]">
            {title}
          </h1>
          {subtitle && <p className="text-[15px] text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1 print:hidden">
          <SearchButton />
          <NotificationsBell />
          <SiteControls />
          <span
            role="img"
            aria-label={t("account")}
            className="ml-1 hidden size-11 items-center justify-center rounded-full bg-night font-heading text-[15px] font-semibold text-on-night sm:flex"
          >
            {initials}
          </span>
        </div>
      </header>
    </>
  );
}
