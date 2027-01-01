"use client";

import { Bell, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { Attention } from "@/actions/attention";
import { useMenu } from "@/components/use-menu";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { SAVED } from "@/lib/errors";
import { formatCount } from "@/lib/format";

/** Brings the part of the page named after the # into view. */
const showPart = (url: string) =>
  document.getElementById(url.split("#")[1] ?? "")?.scrollIntoView();

// What the kept pages are based on (see Attention.changedAt). Outside the component: every page has its own bell.
let seen: string | null | undefined;

/**
 * The bell: how many things wait for you (approvals for managers, your own waiting changes for members), with a
 * short list that links to where they're handled. Read again when the page changes, something is saved, it opens, or
 * the app comes back to the front. If someone else changed something since, the page is refreshed too.
 */
export function NotificationsBell() {
  const t = useTranslations("chrome");
  const locale = useLocale();
  const pathname = usePathname();
  const [data, setData] = useState<Attention | null>(null);
  const [turn, setTurn] = useState(0);
  const ownSave = useRef(false); // our own save has already refreshed the page
  const router = useRouter();
  const { open, setOpen, box } = useMenu();

  useEffect(() => {
    const again = () => setTurn((n) => n + 1);
    const saved = () => {
      ownSave.current = true;
      again();
    };
    const back = () => {
      if (document.visibilityState === "visible") again();
    };
    window.addEventListener(SAVED, saved);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener(SAVED, saved);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  // The bell arrives together with the page's content, which Next.js doesn't wait for when it looks for the #part.
  useEffect(() => {
    showPart(window.location.hash);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/attention")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((a: Attention | null) => {
        if (!live) return;
        setData(a);
        if (!a) return;
        const others = seen !== undefined && seen !== a.changedAt;
        if (others && !ownSave.current) router.refresh();
        seen = a.changedAt;
        ownSave.current = false;
      })
      .catch(() => {}); // the bell is a convenience: a failed count just stays as it was
    return () => {
      live = false;
    };
  }, [pathname, turn, router]);

  if (!data) return null;
  const items = (
    data.manager
      ? [
          {
            n: data.meals,
            text: t("bell.mealsToApprove"),
            href: "/today#meal-requests-heading",
          },
          {
            n: data.entries,
            text: t("bell.entriesToApprove"),
            href: data.entriesHref,
          },
          {
            n: data.joins,
            text: t("bell.joins"),
            href: "/mess#requests-heading",
          },
        ]
      : [
          {
            n: data.meals,
            text: t("bell.myMeals"),
            href: "/today#meal-requests-heading",
          },
          {
            n: data.entries,
            text: t("bell.myEntries"),
            href: data.entriesHref,
          },
        ]
  ).filter((i) => i.n > 0);
  const total = items.reduce((a, i) => a + i.n, 0);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        data-tip={t("bell.label")}
        aria-label={
          total > 0
            ? t("bell.labelCount", { count: formatCount(total, locale) })
            : t("bell.label")
        }
        onClick={() => {
          if (!open) setTurn((n) => n + 1);
          setOpen((o) => !o);
        }}
        className="relative flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
      >
        <Bell className="size-5" strokeWidth={1.75} aria-hidden />
        {total > 0 && (
          <span className="absolute top-1 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-chili px-1 text-[11px] font-bold text-white tabular-nums">
            {formatCount(total, locale)}
          </span>
        )}
      </button>
      <div
        hidden={!open}
        className="menu glass absolute top-full right-0 z-50 mt-2 w-72 rounded-2xl border border-line p-2 shadow-raised max-sm:-right-28 max-sm:origin-[calc(100%-134px)_-8px]"
      >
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
                  onClick={() => {
                    setOpen(false);
                    showPart(i.href); // already on that page: the link alone does nothing the second time
                  }}
                  className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-[15px] hover:bg-accent"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tone font-semibold text-on-tone tabular-nums">
                      {formatCount(i.n, locale)}
                    </span>
                    {i.text}
                  </span>
                  <ChevronRight className="size-4 text-ink-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
