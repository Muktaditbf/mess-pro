import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { formatCount, formatTaka } from "@/lib/format";
import { addDays } from "@/lib/meals/cutoff";
import { DutyRota, MoneyLists } from "../money-lists";
import { MoneyTab } from "../money-tab";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/money/costs">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tabs" });
  return { title: t("costs") };
}

export default async function CostsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/money/costs">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoneyTab
        locale={locale}
        searchParams={searchParams}
        path="/money/costs"
        titleKey="costs"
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
          const t = await getTranslations("costsPage");
          const tm = await getTranslations("moneyPage");
          const money = (p: number) => formatTaka(p, locale);
          const counted = report.bazar.filter((b) => b.status === "approved");
          const days = new Set(counted.map((b) => b.date)).size;
          // Per shopper: trips, and an equal share of each trip's cost (QA 02: a shared trip was counted in full for each).
          const byShopper = new Map<
            string,
            { trips: number; amount: number }
          >();
          for (const b of report.bazar.filter((b) => b.status !== "rejected"))
            for (const id of b.shopperIds) {
              const row = byShopper.get(id) ?? { trips: 0, amount: 0 };
              row.trips += 1;
              row.amount += Math.round(b.amount / b.shopperIds.length);
              byShopper.set(id, row);
            }
          const shoppers = [...byShopper.entries()]
            .map(([id, row]) => ({ id, name: names[id] ?? "", ...row }))
            .sort((a, b) => b.trips - a.trips || b.amount - a.amount);
          const dutyDays = Array.from({ length: 14 }, (_, i) =>
            addDays(today, i),
          );
          const { data: duty } = await session.supabase
            .from("bazar_duty")
            .select("date, member_id")
            .eq("mess_id", session.member.messId)
            .gte("date", dutyDays[0])
            .lte("date", dutyDays[dutyDays.length - 1]);
          const figures = [
            { label: tm("totalBazar"), value: money(report.ledger.totalBazar) },
            {
              label: tm("mealRate"),
              value: money(Math.round(report.ledger.mealRate)),
            },
            { label: t("trips"), value: formatCount(counted.length, locale) },
            {
              label: t("perDay"),
              value: money(
                days ? Math.round(report.ledger.totalBazar / days) : 0,
              ),
            },
          ];
          return (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                {figures.map((f) => (
                  <div key={f.label} className="border-t border-line pt-3">
                    <dt className="text-[14px] text-ink-muted">{f.label}</dt>
                    <dd className="font-heading text-[24px] font-semibold tabular-nums">
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="grid gap-10 lg:grid-cols-2">
                <div className="flex flex-col gap-10">
                  <MoneyLists
                    only="bazar"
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
                </div>
                <div className="flex flex-col gap-10">
                  <section aria-labelledby="shoppers-heading">
                    <h2
                      id="shoppers-heading"
                      className="font-heading text-[20px] font-semibold"
                    >
                      {t("shoppers")}
                    </h2>
                    <p className="mt-1 text-[15px] text-ink-muted">
                      {t("shoppersHint")}
                    </p>
                    {shoppers.length === 0 ? (
                      <p className="mt-2 text-[15px] text-ink-muted">
                        {t("noShoppers")}
                      </p>
                    ) : (
                      <table className="mt-2 w-full text-[15px]">
                        <thead>
                          <tr className="border-b border-line text-left">
                            <th scope="col" className="py-2 font-medium">
                              {t("person")}
                            </th>
                            <th
                              scope="col"
                              className="py-2 text-right font-medium"
                            >
                              {t("tripsColumn")}
                            </th>
                            <th
                              scope="col"
                              className="py-2 text-right font-medium"
                            >
                              {t("spent")}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {shoppers.map((s) => (
                            <tr key={s.id} className="border-b border-line">
                              <th
                                scope="row"
                                className="py-3 text-left font-medium"
                              >
                                {s.name}
                              </th>
                              <td className="py-3 text-right tabular-nums">
                                {formatCount(s.trips, locale)}
                              </td>
                              <td className="py-3 text-right tabular-nums">
                                {money(s.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                  <DutyRota
                    days={dutyDays}
                    duty={Object.fromEntries(
                      (duty ?? []).map((d) => [d.date, d.member_id]),
                    )}
                    people={people}
                    isManager={session.member.isManager}
                  />
                </div>
              </div>
            </>
          );
        }}
      </MoneyTab>
    </Suspense>
  );
}
