import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { KhataHeading, KhataLine, KhataPage } from "@/components/khata-page";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import { formatCount, formatTaka } from "@/lib/format";
import { loadReport } from "@/lib/report";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/math">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "mathPage" });
  return { title: t("title") };
}

export default async function MathPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/math">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MathContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function MathContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/money/math">["searchParams"];
}) {
  const session = await requireMember(locale);
  const requested = (await searchParams).month;
  const { months, month, report } = await loadReport(
    session,
    typeof requested === "string" ? requested : undefined,
  );
  const t = await getTranslations("mathPage");
  const money = (p: number) => formatTaka(p, locale);
  const count = (n: number) => formatCount(n, locale);
  const { ledger } = report;
  const rate = formatTaka(Math.round(ledger.mealRate), locale);

  const approvedBazar = report.bazar.filter((b) => b.status === "approved");
  const approvedDeposits = report.deposits.filter(
    (d) => d.status === "approved",
  );
  const opening = ledger.members.reduce((a, m) => a + m.openingBalance, 0);
  const deposits = approvedDeposits
    .filter((d) => d.type === "deposit")
    .reduce((a, d) => a + d.amount, 0);
  const refunds = approvedDeposits
    .filter((d) => d.type === "refund")
    .reduce((a, d) => a + d.amount, 0);
  const bazarCash = approvedBazar
    .filter((b) => !b.paidBy)
    .reduce((a, b) => a + b.amount, 0);
  const billsCash = report.bills
    .filter((b) => !b.paidBy)
    .reduce((a, b) => a + b.amount, 0);
  const separate = report.billsMode === "separate";
  const sum = ledger.members.reduce((a, m) => a + m.balance, 0);
  const gap = sum - ledger.cashInHand;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={session.member.messName}
        initials={initials(session.member.displayName)}
      />
      <SectionTabs section="money" isManager={session.member.isManager} />
      <MonthSwitcher path="/money/math" months={months} current={month} />
      <p className="max-w-prose text-[15px] text-ink-muted">{t("intro")}</p>

      <KhataPage>
        <KhataHeading>{t("step1")}</KhataHeading>
        {report.members.map((m) => (
          <KhataLine key={m.id}>
            {t("mealsLine", { name: m.name, meals: count(m.meals.total) })}
          </KhataLine>
        ))}
        <KhataLine strong>
          {t("totalMeals", { total: count(ledger.totalMeals) })}
        </KhataLine>

        <KhataHeading>{t("step2")}</KhataHeading>
        <KhataLine strong>
          {ledger.totalMeals > 0
            ? t("rateLine", {
                bazar: money(ledger.totalBazar),
                meals: count(ledger.totalMeals),
                rate,
              })
            : t("noMeals")}
        </KhataLine>

        <KhataHeading>{t("step3")}</KhataHeading>
        {report.members.map((m) => (
          <KhataLine key={m.id}>
            {t("costLine", {
              name: m.name,
              meals: count(m.meals.total),
              rate,
              cost: money(m.ledger.mealCost),
            })}
          </KhataLine>
        ))}
        <KhataLine>
          {t("rounding", { bazar: money(ledger.totalBazar) })}
        </KhataLine>

        <KhataHeading>{t(separate ? "step4Separate" : "step4")}</KhataHeading>
        {report.members.map((m) => (
          <KhataLine key={m.id}>
            {t("daysLine", { name: m.name, days: count(m.daysStayed) })}
          </KhataLine>
        ))}
        <KhataLine strong>
          {t("totalDays", { total: count(ledger.totalDays) })}
        </KhataLine>
        {report.bills.length === 0 && <KhataLine>{t("noBills")}</KhataLine>}
        {report.bills.map((bill, i) =>
          bill.shares ? (
            <div key={bill.id} className="mt-8">
              <KhataLine strong>
                {t("customBillLine", {
                  category: bill.category,
                  amount: money(bill.amount),
                })}
              </KhataLine>
              {report.members
                .filter((m) => m.ledger.billShares[i] > 0)
                .map((m) => (
                  <KhataLine key={m.id}>
                    {t("customShareLine", {
                      name: m.name,
                      share: money(m.ledger.billShares[i]),
                    })}
                  </KhataLine>
                ))}
            </div>
          ) : (
            <div key={bill.id} className="mt-8">
              <KhataLine strong>
                {t("billLine", {
                  category: bill.category,
                  amount: money(bill.amount),
                  days: count(ledger.totalDays),
                })}
              </KhataLine>
              {report.members.map((m) => (
                <KhataLine key={m.id}>
                  {t("shareLine", {
                    name: m.name,
                    days: count(m.daysStayed),
                    share: money(m.ledger.billShares[i]),
                  })}
                </KhataLine>
              ))}
            </div>
          ),
        )}

        <KhataHeading>{t("step5")}</KhataHeading>
        <KhataLine>
          {t(separate ? "balanceKeySeparate" : "balanceKey")}
        </KhataLine>
        {report.members.map((m) => (
          <KhataLine key={m.id}>
            {t(separate ? "balanceLineSeparate" : "balanceLine", {
              name: m.name,
              opening: money(m.ledger.openingBalance),
              paid: money(m.ledger.credits - m.ledger.openingBalance),
              cost: money(m.ledger.mealCost),
              bills: money(m.ledger.billShareTotal),
              balance: formatTaka(m.ledger.balance, locale, { sign: true }),
            })}
          </KhataLine>
        ))}

        <KhataHeading>{t("step6")}</KhataHeading>
        <KhataLine>
          {t(separate ? "cashLineSeparate" : "cashLine", {
            opening: money(opening),
            deposits: money(deposits),
            refunds: money(refunds),
            bazarCash: money(bazarCash),
            billsCash: money(billsCash),
            cash: money(ledger.cashInHand),
          })}
        </KhataLine>
        <KhataLine>{t("sumLine", { sum: money(sum) })}</KhataLine>
        <KhataLine strong>
          {gap === 0
            ? t("match")
            : t("mismatch", { amount: money(Math.abs(gap)) })}
        </KhataLine>
      </KhataPage>
    </div>
  );
}
