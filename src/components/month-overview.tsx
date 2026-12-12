import { getTranslations } from "next-intl/server";
import { formatCount, formatTaka } from "@/lib/format";
import type { MonthReport } from "@/lib/month-report";

/** Today: the month at a glance and "my month" (meals, cost, money in incl. last month, bills owed). */
export async function MonthOverview({
  locale,
  report,
  memberId,
  today,
}: {
  locale: string;
  report: MonthReport;
  memberId: string;
  today: string;
}) {
  const t = await getTranslations("today.overview");
  const money = (p: number) => formatTaka(p, locale);
  const daysLeft = report.days.filter((d) => d > today).length;
  const me = report.members.find((m) => m.id === memberId);
  const g = me?.ledger;
  // Money in this month: deposits − refunds, plus anything carried in from last month (a positive balance).
  const carried = Math.max(0, g?.openingBalance ?? 0);
  const owedFromLast = Math.min(0, g?.openingBalance ?? 0);
  const glance = [
    { label: t("mealRate"), value: money(Math.round(report.ledger.mealRate)) },
    { label: t("meals"), value: formatCount(report.totals.total, locale) },
    { label: t("bazar"), value: money(report.ledger.totalBazar) },
    { label: t("cash"), value: money(report.ledger.cashInHand) },
    { label: t("daysLeft"), value: formatCount(daysLeft, locale) },
  ];
  const mine = g
    ? [
        { label: t("myMeals"), value: formatCount(me.meals.total, locale) },
        { label: t("myCost"), value: money(g.mealCost) },
        {
          label: t("myMoneyIn"),
          value: money(g.deposits - g.refunds + carried),
          note: carried > 0 ? t("carried", { amount: money(carried) }) : null,
        },
        ...(owedFromLast < 0
          ? [{ label: t("owedFromLast"), value: money(-owedFromLast) }]
          : []),
        ...(report.billsMode === "separate"
          ? [
              {
                label: t("billsOwed"),
                value: money(report.billDue[memberId] ?? 0),
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      <section aria-labelledby="glance-heading">
        <h2
          id="glance-heading"
          className="font-heading text-[20px] font-semibold"
        >
          {t("glance")}
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {glance.map((f) => (
            <div
              key={f.label}
              className="rounded-block border border-line bg-surface px-3 py-3"
            >
              <dt className="text-[13px] text-ink-muted">{f.label}</dt>
              <dd className="font-heading text-[20px] font-semibold tabular-nums">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {mine.length > 0 && (
        <section aria-labelledby="mine-heading">
          <h2
            id="mine-heading"
            className="font-heading text-[20px] font-semibold"
          >
            {t("mine")}
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
            {mine.map((f) => (
              <div
                key={f.label}
                className="rounded-block border border-line bg-surface px-3 py-3"
              >
                <dt className="text-[13px] text-ink-muted">{f.label}</dt>
                <dd className="font-heading text-[20px] font-semibold tabular-nums">
                  {f.value}
                </dd>
                {"note" in f && f.note && (
                  <dd className="text-[12px] text-ink-muted">{f.note}</dd>
                )}
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}
