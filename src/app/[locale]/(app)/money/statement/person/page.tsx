import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { KhataHeading, KhataLine, KhataPage } from "@/components/khata-page";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/page-skeleton";
import { Stamp } from "@/components/stamp";
import { Link } from "@/i18n/navigation";
import { initials, requireMember } from "@/lib/auth";
import { monthKey } from "@/lib/data";
import {
  balanceWord,
  formatCount,
  formatDate,
  formatMonth,
  formatTaka,
} from "@/lib/format";
import { countedTotal } from "@/lib/month-report";
import { loadReport } from "@/lib/report";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/statement/person">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "statement" });
  return { title: t("perPerson") };
}

export default async function MemberStatementPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/statement/person">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MemberStatement locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function MemberStatement({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/money/statement/person">["searchParams"];
}) {
  const session = await requireMember(locale);
  const query = await searchParams;
  const requested = query.month;
  const memberId = typeof query.id === "string" ? query.id : "";
  const { month, report } = await loadReport(
    session,
    typeof requested === "string" ? requested : undefined,
  );
  const person = report.members.find((m) => m.id === memberId);
  if (!person) notFound();

  const t = await getTranslations("statement");
  const tm = await getTranslations("moneyPage");
  const tb = await getTranslations("balancesPage");
  const tw = await getTranslations("today.balance");
  const tmath = await getTranslations("mathPage");
  const tmeal = await getTranslations("today.meals");
  const money = (p: number) => formatTaka(p, locale);
  const count = (n: number) => formatCount(n, locale);
  const monthName = formatMonth(month.year, month.month, locale);
  const g = person.ledger;
  const separate = report.billsMode === "separate";
  const days = report.days.filter((d) => {
    const c = report.grid[person.id]?.[d];
    return c && countedTotal(c) > 0;
  });
  const deposits = report.deposits.filter(
    (d) => d.memberId === person.id && d.status === "approved",
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("memberTitle", { name: person.name })}
        subtitle={`${session.member.messName}, ${monthName}`}
        initials={initials(session.member.displayName)}
      />
      <SectionTabs section="money" isManager={session.member.isManager} />
      <Link
        href={{
          pathname: "/money/statement",
          query: { month: monthKey(month) },
        }}
        className="-ml-3 flex h-11 w-fit items-center rounded-full px-3 text-[15px] font-medium hover:bg-accent print:hidden"
      >
        {t("backToStatement")}
      </Link>

      <KhataPage className="pt-8">
        {month.status === "closed" && <Stamp month={monthName} />}
        <KhataHeading>{t("yourMeals")}</KhataHeading>
        <KhataLine>
          {tmeal("breakfast")}: {count(person.meals.breakfast)},{" "}
          {tmeal("dinner")}: {count(person.meals.dinner)}, {tmeal("guests")}:{" "}
          {count(person.meals.guests)}
        </KhataLine>
        <KhataLine strong>
          {tb("meals")}: {count(person.meals.total)}
        </KhataLine>
        <KhataLine>
          {tmath("costLine", {
            name: person.name,
            meals: count(person.meals.total),
            rate: formatTaka(Math.round(report.ledger.mealRate), locale),
            cost: money(g.mealCost),
          })}
        </KhataLine>

        <KhataHeading>{t("daysWithMeals")}</KhataHeading>
        {days.length === 0 && <KhataLine>{t("none")}</KhataLine>}
        {days.map((d) => {
          const c = report.grid[person.id][d];
          const parts = [
            c.breakfast ? tmeal("breakfast") : null,
            c.dinner ? tmeal("dinner") : null,
            c.guestBreakfast + c.guestDinner > 0
              ? `+${count(c.guestBreakfast + c.guestDinner)} ${tmeal("guests")}`
              : null,
          ].filter(Boolean);
          return (
            <KhataLine key={d}>
              {formatDate(d, locale)}: {parts.join(", ")}
            </KhataLine>
          );
        })}

        <KhataHeading>{t("billShares")}</KhataHeading>
        {report.bills.length === 0 && <KhataLine>{t("none")}</KhataLine>}
        {report.bills.map((bill, i) => {
          const cell = report.billBoard[i][person.id];
          const owed = cell ? Math.max(0, cell.share - cell.paid) : 0;
          return (
            <KhataLine key={bill.id}>
              {bill.category} {money(bill.amount)}: {money(g.billShares[i])}
              {!bill.shares &&
                ` (${count(person.daysStayed)} / ${count(report.ledger.totalDays)})`}
              {separate &&
                g.billShares[i] > 0 &&
                `, ${owed > 0 ? tm("stillOwed", { amount: money(owed) }) : tm("paidInFull")}`}
            </KhataLine>
          );
        })}

        <KhataHeading>{t("payments")}</KhataHeading>
        {deposits.length === 0 && g.bazarPaidOwn + g.billsPaidOwn === 0 && (
          <KhataLine>{t("none")}</KhataLine>
        )}
        {deposits.map((d) => (
          <KhataLine key={d.id}>
            {formatDate(d.date, locale)}:{" "}
            {d.type === "refund" ? `${tm("refund")} −` : ""}
            {money(d.amount)}
          </KhataLine>
        ))}
        {g.bazarPaidOwn > 0 && (
          <KhataLine>
            {tm("bazar")}: {money(g.bazarPaidOwn)}
          </KhataLine>
        )}
        {!separate && g.billsPaidOwn > 0 && (
          <KhataLine>
            {tm("bills")}: {money(g.billsPaidOwn)}
          </KhataLine>
        )}

        <KhataHeading>{t("result")}</KhataHeading>
        <KhataLine>
          {tmath(separate ? "balanceKeySeparate" : "balanceKey")}
        </KhataLine>
        <KhataLine strong>
          {money(g.openingBalance)} + {money(g.credits - g.openingBalance)} −{" "}
          {money(g.mealCost)}
          {separate ? "" : ` − ${money(g.billShareTotal)}`} ={" "}
          {formatTaka(g.balance, locale, { sign: true })}{" "}
          {tw(balanceWord(g.balance))}
        </KhataLine>
      </KhataPage>
    </div>
  );
}
