import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { SectionHeader } from "@/components/section-header";
import { Link } from "@/i18n/navigation";
import { requireMember } from "@/lib/auth";
import { monthKey } from "@/lib/data";
import { formatShortDate, formatTaka } from "@/lib/format";
import { loadMoney } from "@/lib/money-page";
import { cn } from "@/lib/utils";
import { MonthActions } from "./month-actions";
import { Approvals } from "./money-lists";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "moneyPage" });
  return { title: t("title") };
}

export default async function MoneyPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoneyContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function MoneyContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/money">["searchParams"];
}) {
  "use cache: private"; // kept only in this person's browser, so links can load it before the tap
  const session = await requireMember(locale);
  const { member } = session;
  const requested = (await searchParams).month;
  const { months, month, today, report, names } = await loadMoney(
    session,
    typeof requested === "string" ? requested : undefined,
  );
  const t = await getTranslations("moneyPage");
  const money = (p: number) => formatTaka(p, locale);
  const isOpen = month.status === "open";
  const query = { month: monthKey(month) };
  const totalDeposits = report.ledger.members.reduce(
    (a, m) => a + m.deposits - m.refunds,
    0,
  );
  const billsOwed = Object.values(report.billDue).reduce((a, b) => a + b, 0);
  const figures: { label: string; value: string; href?: string }[] = [
    { label: t("mealRate"), value: money(Math.round(report.ledger.mealRate)) },
    {
      label: t("totalBazar"),
      value: money(report.ledger.totalBazar),
      href: "/money/costs",
    },
    {
      label: t("totalDeposits"),
      value: money(totalDeposits),
      href: "/money/deposits",
    },
    {
      label: t("totalBills"),
      value: money(report.ledger.totalBills),
      href: "/money/bills",
    },
    ...(report.billsMode === "separate"
      ? [
          {
            label: t("billsOwed"),
            value: money(billsOwed),
            href: "/money/bills",
          },
        ]
      : []),
    ...(member.isManager
      ? [{ label: t("cashInHand"), value: money(report.ledger.cashInHand) }]
      : []),
  ];
  const recent = [
    ...report.bazar
      .filter((b) => b.status !== "rejected")
      .map((b) => ({
        id: b.id,
        date: b.date,
        title: b.note || t("bazar"),
        detail: b.shopperIds.map((id) => names[id] ?? "").join(", "),
        amount: b.amount,
        href: "/money/costs",
      })),
    ...report.deposits
      .filter((d) => d.status !== "rejected")
      .map((d) => ({
        id: d.id,
        date: d.date,
        title: names[d.memberId] ?? "",
        detail: t(d.type === "refund" ? "refund" : "deposit"),
        amount: d.type === "refund" ? -d.amount : d.amount,
        href: "/money/deposits",
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  return (
    <div className="flex flex-col gap-10">
      <SectionHeader
        title={t("title")}
        member={member}
        section="money"
        month={{ path: "/money", months, current: month }}
      />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {figures.map((f) => (
          <div key={f.label} className="border-t border-line pt-3">
            <dt className="text-[14px] text-ink-muted">{f.label}</dt>
            <dd className="font-heading text-[24px] font-semibold tabular-nums">
              {f.href ? (
                <Link
                  href={{ pathname: f.href, query }}
                  className="underline-offset-4 hover:underline"
                >
                  {f.value}
                </Link>
              ) : (
                f.value
              )}
            </dd>
          </div>
        ))}
      </dl>

      {member.isManager && (
        <MonthActions
          monthId={month.id}
          year={month.year}
          month={month.month}
          status={month.status}
          ended={monthKey(month) < today.slice(0, 7)}
          waiting={report.pendingCount}
        />
      )}

      {member.isManager && isOpen && (
        <Approvals
          bazar={report.bazar.filter((b) => b.status === "pending")}
          deposits={report.deposits.filter((d) => d.status === "pending")}
          names={names}
        />
      )}

      <section aria-labelledby="recent-heading">
        <h2
          id="recent-heading"
          className="font-heading text-[20px] font-semibold"
        >
          {t("recent")}
        </h2>
        {recent.length === 0 ? (
          <p className="mt-2 text-[15px] text-ink-muted">{t("recentEmpty")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {recent.map((r) => (
              <li key={r.id}>
                <Link
                  href={{ pathname: r.href, query }}
                  className="flex min-h-16 items-center gap-3 py-2 transition-colors hover:bg-accent"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[16px] font-medium">
                      {r.title}
                    </span>
                    <span className="text-[13px] text-ink-muted">
                      {[formatShortDate(r.date, locale), r.detail]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "font-heading text-[18px] font-semibold tabular-nums",
                      r.amount < 0 && "text-chili",
                    )}
                  >
                    {money(r.amount)}
                  </span>
                  <ChevronRight
                    className="size-5 shrink-0 text-ink-muted"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
