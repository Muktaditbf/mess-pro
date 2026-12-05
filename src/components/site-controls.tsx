"use client";

import { useLocale, useTranslations } from "next-intl";
import { AppearanceMenu } from "@/components/appearance-menu";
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

/** The mark: a day split into breakfast (turmeric) and dinner (night). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <path d="M16 2a14 14 0 0 0 0 28Z" className="fill-turmeric" />
      <path d="M16 2a14 14 0 0 1 0 28Z" className="fill-night" />
    </svg>
  );
}
