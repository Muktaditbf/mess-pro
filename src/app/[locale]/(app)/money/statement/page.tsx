import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { KhataHeading, KhataLine, KhataPage } from "@/components/khata-page";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/page-skeleton";
import { Stamp } from "@/components/stamp";
import { Link } from "@/i18n/navigation";
import { initials, requireMember } from "@/lib/auth";
import { monthKey } from "@/lib/data";
import {
  balanceWord,
  dhakaToday,
  formatCount,
  formatDate,
  formatMonth,
  formatTaka,
} from "@/lib/format";
import { countedTotal, notYet } from "@/lib/month-report";
import { loadReport } from "@/lib/report";
import { StatementActions } from "./statement-actions";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/statement">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "statement" });
  return { title: t("title") };
}

export default async function StatementPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/statement">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StatementContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function StatementContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/money/statement">["searchParams"];
}) {
  const session = await requireMember(locale);
  const requested = (await searchParams).month;
  const [{ months, month, report }, { data: all }] = await Promise.all([
    loadReport(session, typeof requested === "string" ? requested : undefined),
    session.supabase
      .from("mess_members")
      .select("id, display_name")
      .eq("mess_id", session.member.messId),
  ]);
  const t = await getTranslations("statement");
  const tm = await getTranslations("moneyPage");
  const tb = await getTranslations("balancesPage");
  const tw = await getTranslations("today.balance");
  const ts = await getTranslations("sheet");
  const money = (p: number) => formatTaka(p, locale);
  const count = (n: number) => formatCount(n, locale);
  const { ledger } = report;
  const separate = report.billsMode === "separate";
  const monthName = formatMonth(month.year, month.month, locale);
  const rate = formatTaka(Math.round(ledger.mealRate), locale);
  const deposits = report.deposits
    .filter((d) => d.status === "approved")
    .reduce((a, d) => a + (d.type === "deposit" ? d.amount : -d.amount), 0);
  const names = Object.fromEntries(
    (all ?? []).map((m) => [m.id, m.display_name]),
  );

  const shareText = [
    t("shareHeader", { mess: session.member.messName, month: monthName }),
    t("shareRate", {
      rate,
      meals: count(ledger.totalMeals),
      bazar: money(ledger.totalBazar),
    }),
    t("shareBills", { bills: money(ledger.totalBills) }),
    "",
    ...report.members.map((m) =>
      t("shareLine", {
        name: m.name,
        balance: formatTaka(m.ledger.balance, locale, { sign: true }),
        word: tw(balanceWord(m.ledger.balance)),
      }),
    ),
  ].join("\n");
  const countedDays = report.days.filter((d) =>
    report.members.some((m) => {
      const c = report.grid[m.id]?.[d];
      return c && !notYet(c);
    }),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={session.member.messName}
        initials={initials(session.member.displayName)}
      />
      <SectionTabs section="money" isManager={session.member.isManager} />
      <div className="print:hidden">
        <MonthSwitcher
          path="/money/statement"
          months={months}
          current={month}
        />
      </div>
      <StatementActions
        shareText={shareText}
        excelHref={`/api/export?month=${monthKey(month)}&locale=${locale}`}
        savedHref={
          month.status === "closed"
            ? `/api/report?month=${monthKey(month)}`
            : undefined
        }
      />

      <KhataPage className="pt-8">
        {month.status === "closed" && <Stamp month={monthName} />}
        <h2 className="font-heading text-[22px] leading-8 font-bold">
          {session.member.messName}
        </h2>
        <KhataLine strong>
          {monthName}, {ts(month.status)}
        </KhataLine>

        <KhataHeading>{t("summary")}</KhataHeading>
        <KhataLine>
          {tm("mealRate")}: {rate}
        </KhataLine>
        <KhataLine>
          {ts("totalMeals")}: {count(ledger.totalMeals)}
        </KhataLine>
        <KhataLine>
          {tm("totalBazar")}: {money(ledger.totalBazar)}
        </KhataLine>
        <KhataLine>
          {tm("totalBills")}: {money(ledger.totalBills)}
        </KhataLine>
        <KhataLine>
          {tm("totalDeposits")}: {money(deposits)}
        </KhataLine>
        <KhataLine>
          {tm("cashInHand")}: {money(ledger.cashInHand)}
        </KhataLine>

        <KhataHeading>{tb("title")}</KhataHeading>
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[34rem] text-[15px] tabular-nums">
            <thead>
              <tr className="h-8 text-left">
                <th className="font-medium">{tb("member")}</th>
                <th className="text-right font-medium">{tb("meals")}</th>
                <th className="text-right font-medium">{tb("mealCost")}</th>
                <th className="text-right font-medium">
                  {tb(separate ? "billsDue" : "bills")}
                </th>
                <th className="text-right font-medium">{tb("paid")}</th>
                <th className="text-right font-medium">{tb("balance")}</th>
              </tr>
            </thead>
            <tbody>
              {report.members.map((m) => (
                <tr key={m.id} className="h-8">
                  <td>
                    <Link
                      href={{
                        pathname: "/money/statement/person",
                        query: { month: monthKey(month), id: m.id },
                      }}
                      className="underline-offset-4 hover:underline"
                    >
                      {m.name}
                    </Link>
                  </td>
                  <td className="text-right">{count(m.meals.total)}</td>
                  <td className="text-right">{money(m.ledger.mealCost)}</td>
                  <td className="text-right">
                    {money(
                      separate
                        ? (report.billDue[m.id] ?? 0)
                        : m.ledger.billShareTotal,
                    )}
                  </td>
                  <td className="text-right">
                    {money(m.ledger.credits - m.ledger.openingBalance)}
                  </td>
                  <td className="text-right font-semibold">
                    {formatTaka(m.ledger.balance, locale, { sign: true })}{" "}
                    {tw(balanceWord(m.ledger.balance))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <KhataHeading>{tm("bazar")}</KhataHeading>
        {report.bazar.filter((b) => b.status === "approved").length === 0 && (
          <KhataLine>{t("none")}</KhataLine>
        )}
        {report.bazar
          .filter((b) => b.status === "approved")
          .map((b) => (
            <KhataLine key={b.id}>
              {formatDate(b.date, locale)}: {money(b.amount)}
              {b.note ? `, ${b.note}` : ""}
              {b.paidBy
                ? `, ${tm("paidBy", { name: names[b.paidBy] ?? "" })}`
                : ""}
            </KhataLine>
          ))}

        <KhataHeading>{tm("bills")}</KhataHeading>
        {report.bills.length === 0 && <KhataLine>{t("none")}</KhataLine>}
        {report.bills.map((b, i) => {
          const owed = Object.values(report.billBoard[i]).reduce(
            (a, c) => a + Math.max(0, c.share - c.paid),
            0,
          );
          return (
            <KhataLine key={b.id}>
              {b.category}: {money(b.amount)}
              {b.paidBy
                ? `, ${tm(separate ? "collectedBy" : "paidBy", { name: names[b.paidBy] ?? "" })}`
                : ""}
              {separate &&
                `, ${owed > 0 ? tm("stillOwed", { amount: money(owed) }) : tm("allPaid")}`}
            </KhataLine>
          );
        })}

        <KhataHeading>{tm("deposits")}</KhataHeading>
        {report.deposits.filter((d) => d.status === "approved").length ===
          0 && <KhataLine>{t("none")}</KhataLine>}
        {report.deposits
          .filter((d) => d.status === "approved")
          .map((d) => (
            <KhataLine key={d.id}>
              {formatDate(d.date, locale)}: {names[d.memberId]}{" "}
              {d.type === "refund" ? `(${tm("refund")}) −` : ""}
              {money(d.amount)}
            </KhataLine>
          ))}

        <KhataHeading>
          {(await getTranslations("mealsPage"))("sheet")}
        </KhataHeading>
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-[13px] tabular-nums">
            <thead>
              <tr className="h-8 text-left">
                <th className="pr-2 font-medium">{tb("member")}</th>
                {countedDays.map((d) => (
                  <th key={d} className="px-0.5 text-center font-normal">
                    {count(Number(d.slice(8)))}
                  </th>
                ))}
                <th className="pl-2 text-right font-medium">{tb("total")}</th>
              </tr>
            </thead>
            <tbody>
              {report.members.map((m) => (
                <tr key={m.id} className="h-8">
                  <td className="pr-2 whitespace-nowrap">{m.name}</td>
                  {countedDays.map((d) => {
                    const c = report.grid[m.id]?.[d];
                    return (
                      <td key={d} className="px-0.5 text-center">
                        {c && !notYet(c) ? count(countedTotal(c)) : ""}
                      </td>
                    );
                  })}
                  <td className="pl-2 text-right font-semibold">
                    {count(m.meals.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-8 text-[13px] text-ink-muted">
          {t("generated", { date: formatDate(dhakaToday(), locale) })}
        </p>
      </KhataPage>
    </div>
  );
}
