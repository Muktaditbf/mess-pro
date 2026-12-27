"use client";

import { useLocale, useTranslations } from "next-intl";
import { AppearanceMenu } from "@/components/appearance-menu";
import { TAKA } from "@/components/taka";
import { Link, usePathname } from "@/i18n/navigation";

/** Language switch and the appearance menu (theme and accent colour), used in every header. */
export function SiteControls() {
  const t = useTranslations("chrome");
  const locale = useLocale();
  const pathname = usePathname();
  const other = locale === "bn" ? "en" : "bn";

  return (
    <div className="flex items-center gap-1">
      <Link
        href={pathname}
        locale={other}
        lang={other}
        className="flex h-11 items-center rounded-full px-3 text-[15px] font-medium text-ink-muted transition-colors hover:bg-accent hover:text-ink"
      >
        {t("switchLocaleShort")}
      </Link>
      <AppearanceMenu />
    </div>
  );
}

/** The mark: the taka on a plate (same drawing as src/app/icon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <defs>
        <linearGradient id="logo-plate" x2="0" y2="1">
          <stop stopColor="#ffc24d" />
          <stop offset="1" stopColor="#f09a12" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8.5" fill="url(#logo-plate)" />
      <circle cx="16" cy="16" r="11.4" fill="#fff" />
      <circle cx="16" cy="16" r="9.2" fill="none" stroke="#e3e8e2" />
      <path d={TAKA} transform="translate(16 16) scale(12.4)" fill="#0f6a34" />
    </svg>
  );
}
