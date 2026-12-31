import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import {
  balanceTone,
  balanceWord,
  formatCount,
  formatTaka,
} from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { monthKey } from "@/lib/data";
import { loadReport } from "@/lib/report";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/balances">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "balancesPage" });
  return { title: t("title") };
}

export default async function BalancesPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/balances">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BalancesContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function BalancesContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/money/balances">["searchParams"];
}) {
  const session = await requireMember(locale);
  const requested = (await searchParams).month;
  const { months, month, report } = await loadReport(
    session,
    typeof requested === "string" ? requested : undefined,
  );
  const t = await getTranslations("balancesPage");
  const tb = await getTranslations("today.balance");
  const money = (p: number) => formatTaka(p, locale);
  // Bills collected separately are shown as "still owed" and are not part of the meal balance.
  const separate = report.billsMode === "separate";
  const rows = report.members.map((m) => ({
    id: m.id,
    name: m.name,
    days: m.daysStayed,
    meals: m.meals.total,
    mealCost: m.ledger.mealCost,
    bills: separate ? (report.billDue[m.id] ?? 0) : m.ledger.billShareTotal,
    paid: m.ledger.credits - m.ledger.openingBalance,
    opening: m.ledger.openingBalance,
    balance: m.ledger.balance,
  }));
  const sum = (key: keyof (typeof rows)[number]) =>
    rows.reduce((a, r) => a + (r[key] as number), 0);
  const unshared =
    report.ledger.unallocatedBazar +
    (separate ? 0 : report.ledger.unallocatedBills);

  const head = [
    "member",
    "days",
    "meals",
    "mealCost",
    "bills",
    "paid",
    "opening",
    "balance",
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={session.member.messName}
        initials={initials(session.member.displayName)}
      />
      <SectionTabs section="money" isManager={session.member.isManager} />
      <MonthSwitcher path="/money/balances" months={months} current={month} />
      <p className="max-w-prose text-[15px] text-ink-muted">
        {t("intro")} {month.status === "open" && t("soFar")}
      </p>

      <div
        role="region"
        aria-label={t("title")}
        tabIndex={0}
        className="overflow-x-auto rounded-block border border-line bg-surface"
      >
        <table className="w-max min-w-full border-separate border-spacing-0 text-[15px]">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={cn(
                    "border-b border-line px-3 py-3 font-medium whitespace-nowrap",
                    i === 0
                      ? "sticky left-0 z-10 bg-surface text-left"
                      : "text-right",
                  )}
                >
                  {h === "bills" && separate ? t("billsDue") : t(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-3 text-left font-medium"
                >
                  {r.name}
                </th>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {formatCount(r.days, locale)}
                </td>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {formatCount(r.meals, locale)}
                </td>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {money(r.mealCost)}
                </td>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {money(r.bills)}
                </td>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {money(r.paid)}
                </td>
                <td className="border-b border-line px-3 text-right tabular-nums">
                  {money(r.opening)}
                </td>
                <td
                  className={cn(
                    "border-b border-line px-3 py-2 text-right",
                    balanceTone(r.balance),
                  )}
                >
                  <span className="block font-heading text-[17px] font-semibold tabular-nums">
                    {formatTaka(r.balance, locale, { sign: true })}
                  </span>
                  <span className="text-[12px]">
                    {tb(balanceWord(r.balance))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-surface px-3 py-3 text-left"
              >
                {t("total")}
              </th>
              <td className="px-3 text-right tabular-nums">
                {formatCount(sum("days"), locale)}
              </td>
              <td className="px-3 text-right tabular-nums">
                {formatCount(sum("meals"), locale)}
              </td>
              <td className="px-3 text-right tabular-nums">
                {money(sum("mealCost"))}
              </td>
              <td className="px-3 text-right tabular-nums">
                {money(sum("bills"))}
              </td>
              <td className="px-3 text-right tabular-nums">
                {money(sum("paid"))}
              </td>
              <td className="px-3 text-right tabular-nums">
                {money(sum("opening"))}
              </td>
              <td className="px-3 text-right font-heading text-[17px] tabular-nums">
                {formatTaka(sum("balance"), locale, { sign: true })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {session.member.isManager && month.status === "open" && (
        <Link
          href={`/add/due?month=${monthKey(month)}`}
          className="inline-flex min-h-11 items-center self-start text-[15px] font-medium underline underline-offset-4"
        >
          {t("addDue")}
        </Link>
      )}
      <p className="text-[14px] text-ink-muted">
        {t("paidHint")} {separate && t("billsDueHint")}
      </p>
      <p className="text-[15px]">
        {unshared > 0
          ? t("unshared", { amount: money(unshared) })
          : t("check", { sum: money(sum("balance")) })}
      </p>
    </div>
  );
}
