import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { BillBoard } from "../bill-board";
import { MoneyLists } from "../money-lists";
import { MoneyTab } from "../money-tab";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/bills">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tabs" });
  return { title: t("bills") };
}

export default async function BillsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/bills">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoneyTab
        locale={locale}
        searchParams={searchParams}
        path="/money/bills"
        titleKey="bills"
      >
        {async ({
          report,
          month,
          today,
          people,
          categories,
          names,
          session,
        }) => {
          const t = await getTranslations("billsPage");
          return (
            <>
              {report.billsMode === "separate" ? (
                <BillBoard
                  bills={report.bills}
                  board={report.billBoard}
                  due={report.billDue}
                  payments={report.billPayments}
                  people={people}
                  names={names}
                  myMemberId={session.member.id}
                  isManager={session.member.isManager}
                />
              ) : (
                <p className="max-w-prose text-[15px] text-ink-muted">
                  {t("pooled")}
                </p>
              )}
              <MoneyLists
                only="bills"
                bazar={report.bazar}
                bills={report.bills}
                deposits={report.deposits}
                categories={categories}
                monthId={month.id}
                billsMode={report.billsMode}
                people={people}
                names={names}
                myMemberId={session.member.id}
                myUserId={session.userId}
                isManager={session.member.isManager}
                isOpen={month.status === "open"}
                today={today}
              />
            </>
          );
        }}
      </MoneyTab>
    </Suspense>
  );
}
