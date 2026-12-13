import { getTranslations } from "next-intl/server";
import {
  balanceTone,
  balanceWord,
  formatCount,
  formatTaka,
} from "@/lib/format";
import type { MonthReport } from "@/lib/month-report";
import { cn } from "@/lib/utils";

/** Overview: my balance, then my month (meals, cost, money in incl. last month, bills owed). */
export async function BalanceHero({
  locale,
  report,
  memberId,
}: {
  locale: string;
  report: MonthReport;
  memberId: string;
}) {
  const t = await getTranslations("today");
  const money = (p: number) => formatTaka(p, locale);
  const me = report.members.find((m) => m.id === memberId);
  const g = me?.ledger;
  const balance = g?.balance ?? 0;
  // Money in this month: deposits − refunds, plus anything carried in from last month (a positive balance).
  const carried = Math.max(0, g?.openingBalance ?? 0);
  const owedFromLast = Math.min(0, g?.openingBalance ?? 0);
  const mine = g
    ? [
        {
          label: t("overview.myMeals"),
          value: formatCount(me.meals.total, locale),
        },
        { label: t("overview.myCost"), value: money(g.mealCost) },
        {
          label: t("overview.myMoneyIn"),
          value: money(g.deposits - g.refunds + carried),
          note:
            carried > 0
              ? t("overview.carried", { amount: money(carried) })
              : null,
        },
        ...(owedFromLast < 0
          ? [{ label: t("overview.owedFromLast"), value: money(-owedFromLast) }]
          : []),
        ...(report.billsMode === "separate"
          ? [
              {
                label: t("overview.billsOwed"),
                value: money(report.billDue[memberId] ?? 0),
              },
            ]
          : []),
      ]
    : [];

  return (
    <section
      aria-labelledby="balance-heading"
      className="rounded-block border border-line bg-surface p-5 shadow-raised"
    >
      <h2 id="balance-heading" className="text-[15px] text-ink-muted">
        {t("balance.heading")}
      </h2>
      <p
        className={cn(
          "mt-1 flex flex-wrap items-baseline gap-x-3",
          balanceTone(balance),
        )}
      >
        <span className="font-heading text-[40px] leading-none font-bold tracking-tight tabular-nums">
          {formatTaka(balance, locale, { sign: true })}
        </span>
        <span className="text-[16px] font-medium">
          {t(`balance.${balanceWord(balance)}`)}
        </span>
      </p>
      {mine.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
          {mine.map((f) => (
            <div key={f.label} className="rounded-[14px] bg-ink/5 px-3 py-2.5">
              <dt className="text-[13px] leading-tight text-ink-muted">
                {f.label}
              </dt>
              <dd className="mt-0.5 font-heading text-[18px] font-semibold tabular-nums">
                {f.value}
              </dd>
              {"note" in f && f.note && (
                <dd className="text-[12px] text-ink-muted">{f.note}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Overview: the mess's month so far, each number in its own tile (the owner's design, 2026-12-13). */
export async function MonthGlance({
  locale,
  report,
  today,
}: {
  locale: string;
  report: MonthReport;
  today: string;
}) {
  const t = await getTranslations("today.overview");
  const money = (p: number) => formatTaka(p, locale);
  const daysLeft = report.days.filter((d) => d > today).length;
  const month = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${today}T00:00:00Z`));
  const glance = [
    { label: t("mealRate"), value: money(Math.round(report.ledger.mealRate)) },
    { label: t("cash"), value: money(report.ledger.cashInHand) },
    { label: t("bazar"), value: money(report.ledger.totalBazar) },
    { label: t("meals"), value: formatCount(report.totals.total, locale) },
    { label: t("bills"), value: money(report.ledger.totalBills) },
    { label: t("daysLeft"), value: formatCount(daysLeft, locale) },
  ];

  return (
    <section aria-labelledby="glance-heading">
      <h2
        id="glance-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("glance", { month })}
      </h2>
      <dl className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        {glance.map((f) => (
          <div
            key={f.label}
            className="flex flex-col items-center justify-center rounded-block border border-line bg-surface px-1.5 py-3 text-center"
          >
            <dt className="text-[13px] leading-tight text-ink-muted">
              {f.label}
            </dt>
            <dd className="mt-1 font-heading text-[16px] font-semibold tabular-nums sm:text-[20px]">
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
