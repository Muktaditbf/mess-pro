import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { formatShortDate, formatTaka } from "@/lib/format";
import { MoneyLists } from "../money-lists";
import { MoneyTab } from "../money-tab";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/deposits">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tabs" });
  return { title: t("deposits") };
}

export default async function DepositsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/deposits">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoneyTab
        locale={locale}
        searchParams={searchParams}
        path="/money/deposits"
        titleKey="deposits"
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
          const t = await getTranslations("depositsPage");
          const money = (p: number) => formatTaka(p, locale);
          // One column per day money came in, like the rounds on a mess sheet.
          const counted = report.deposits.filter(
            (d) => d.status === "approved",
          );
          const dates = [...new Set(counted.map((d) => d.date))].sort();
          const cell = (memberId: string, date?: string) =>
            counted
              .filter(
                (d) => d.memberId === memberId && (!date || d.date === date),
              )
              .reduce(
                (a, d) => a + (d.type === "deposit" ? d.amount : -d.amount),
                0,
              );
          const rows = report.members.filter(
            (m) => !m.leftOn || cell(m.id) !== 0 || m.daysStayed > 0,
          );
          // Last month's balance comes in as money (or as money owed) — closing carries it here.
          const opening = (id: string) =>
            report.members.find((x) => x.id === id)?.ledger.openingBalance ?? 0;
          const carried = (id: string) => Math.max(0, opening(id));
          const showCarried = rows.some((m) => opening(m.id) !== 0);
          const total = (id: string) => cell(id) + carried(id);
          const grand = rows.reduce((a, m) => a + total(m.id), 0);
          const num =
            "border-b border-line px-3 py-3 text-right tabular-nums whitespace-nowrap";
          return (
            <>
              <section
                aria-labelledby="board-heading"
                className="flex flex-col gap-3"
              >
                <h2
                  id="board-heading"
                  className="font-heading text-[20px] font-semibold"
                >
                  {t("board")}
                </h2>
                <p className="max-w-prose text-[15px] text-ink-muted">
                  {t("boardHint")}
                </p>
                {dates.length === 0 && !showCarried ? (
                  <p className="text-[15px] text-ink-muted">{t("none")}</p>
                ) : (
                  <div
                    role="region"
                    aria-label={t("board")}
                    tabIndex={0}
                    className="overflow-x-auto rounded-block border border-line bg-surface"
                  >
                    <table className="w-max min-w-full border-separate border-spacing-0 text-[15px]">
                      <thead>
                        <tr>
                          <th
                            scope="col"
                            className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-3 text-left font-medium"
                          >
                            {t("member")}
                          </th>
                          {showCarried && (
                            <th scope="col" className={`${num} font-medium`}>
                              {t("fromLastMonth")}
                            </th>
                          )}
                          {dates.map((d) => (
                            <th
                              key={d}
                              scope="col"
                              className={`${num} font-medium`}
                            >
                              {formatShortDate(d, locale)}
                            </th>
                          ))}
                          <th scope="col" className={`${num} font-semibold`}>
                            {t("total")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((m) => (
                          <tr key={m.id}>
                            <th
                              scope="row"
                              className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-3 text-left font-medium whitespace-nowrap"
                            >
                              {m.name}
                            </th>
                            {showCarried && (
                              <td
                                className={`${num} ${opening(m.id) < 0 ? "text-chili" : opening(m.id) === 0 ? "text-ink-muted" : ""}`}
                              >
                                {opening(m.id) === 0
                                  ? "–"
                                  : opening(m.id) > 0
                                    ? money(opening(m.id))
                                    : t("owes", {
                                        amount: money(-opening(m.id)),
                                      })}
                              </td>
                            )}
                            {dates.map((d) => {
                              const v = cell(m.id, d);
                              return (
                                <td
                                  key={d}
                                  className={`${num} ${v === 0 ? "text-ink-muted" : ""}`}
                                >
                                  {v === 0 ? "–" : money(v)}
                                </td>
                              );
                            })}
                            <td className={`${num} font-semibold`}>
                              {money(total(m.id))}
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
                          {showCarried && (
                            <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                              {money(
                                rows.reduce((a, m) => a + carried(m.id), 0),
                              )}
                            </td>
                          )}
                          {dates.map((d) => (
                            <td
                              key={d}
                              className="px-3 py-3 text-right whitespace-nowrap tabular-nums"
                            >
                              {money(
                                counted
                                  .filter((x) => x.date === d)
                                  .reduce(
                                    (a, x) =>
                                      a +
                                      (x.type === "deposit"
                                        ? x.amount
                                        : -x.amount),
                                    0,
                                  ),
                              )}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right font-heading text-[17px] whitespace-nowrap tabular-nums">
                            {money(grand)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </section>
              <MoneyLists
                only="deposits"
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
