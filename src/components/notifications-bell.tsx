"use client";

import { Bell, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { attention, type Attention } from "@/actions/attention";
import { Link, usePathname } from "@/i18n/navigation";
import { formatCount } from "@/lib/format";

/**
 * The bell: how many things wait for you (approvals for managers, your own waiting changes for members), with a
 * short list that links to where they're handled. Read again whenever the page changes.
 */
export function NotificationsBell() {
  const t = useTranslations("chrome");
  const locale = useLocale();
  const pathname = usePathname();
  const [data, setData] = useState<Attention | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    attention()
      .then((a) => live && setData(a))
      .catch(() => {}); // the bell is a convenience: a failed count just stays as it was
    return () => {
      live = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && box.current?.contains(e.target as Node))
        return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!data) return null;
  const items = (
    data.manager
      ? [
          { n: data.meals, text: t("bell.mealsToApprove"), href: "/today" },
          { n: data.entries, text: t("bell.entriesToApprove"), href: "/money" },
          { n: data.joins, text: t("bell.joins"), href: "/mess" },
        ]
      : [
          { n: data.meals, text: t("bell.myMeals"), href: "/today" },
          { n: data.entries, text: t("bell.myEntries"), href: "/money" },
        ]
  ).filter((i) => i.n > 0);
  const total = items.reduce((a, i) => a + i.n, 0);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={
          total > 0
            ? t("bell.labelCount", { count: formatCount(total, locale) })
            : t("bell.label")
        }
        onClick={() => setOpen((o) => !o)}
        className="relative flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
      >
        <Bell className="size-5" strokeWidth={1.75} aria-hidden />
        {total > 0 && (
          <span className="absolute top-1 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-chili px-1 text-[11px] font-bold text-white tabular-nums">
            {formatCount(total, locale)}
          </span>
        )}
      </button>
      {open && (
        <div className="glass absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-line p-2 shadow-raised">
          <p className="px-3 pt-2 pb-1 text-[13px] font-medium text-ink-muted">
            {t(data.manager ? "bell.headingManager" : "bell.headingMember")}
          </p>
          {items.length === 0 ? (
            <p className="px-3 pb-3 text-[15px]">{t("bell.none")}</p>
          ) : (
            <ul>
              {items.map((i) => (
                <li key={i.text}>
                  <Link
                    href={i.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-[15px] hover:bg-accent"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tone font-semibold text-on-tone tabular-nums">
                        {formatCount(i.n, locale)}
                      </span>
                      {i.text}
                    </span>
                    <ChevronRight
                      className="size-4 text-ink-muted"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
