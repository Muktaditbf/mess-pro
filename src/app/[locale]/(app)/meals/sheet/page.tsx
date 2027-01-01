import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { MealRequests } from "@/components/meal-requests";
import { PageSkeleton } from "@/components/page-skeleton";
import { pendingMealRequests } from "@/lib/meal-requests";
import { SectionHeader } from "@/components/section-header";
import { requireMember } from "@/lib/auth";
import { loadReport } from "@/lib/report";
import { MealSheet } from "../meal-sheet";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/meals/sheet">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tabs" });
  return { title: t("mealSheet") };
}

export default async function MealSheetPage({
  params,
  searchParams,
}: PageProps<"/[locale]/meals/sheet">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SheetContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function SheetContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/meals/sheet">["searchParams"];
}) {
  "use cache: private"; // kept only in this person's browser, so links can load it before the tap
  const session = await requireMember(locale);
  const { member } = session;
  const requested = (await searchParams).month;
  const [{ months, month, cutoffs, today, report }, requests] =
    await Promise.all([
      loadReport(
        session,
        typeof requested === "string" ? requested : undefined,
      ),
      member.isManager ? pendingMealRequests(session, member.messId) : [],
    ]);
  const t = await getTranslations("mealsPage");
  const tt = await getTranslations("tabs");

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title={tt("mealSheet")}
        member={member}
        section="meals"
        month={{ path: "/meals/sheet", months, current: month }}
      />
      {member.isManager && (
        <MealRequests
          requests={requests}
          names={Object.fromEntries(report.members.map((m) => [m.id, m.name]))}
          isManager
        />
      )}
      {month.status === "closed" && (
        <p className="text-[15px] text-ink-muted">{t("closedNote")}</p>
      )}
      <MealSheet
        days={report.days}
        members={report.members.map((m) => ({
          id: m.id,
          name: m.name,
          meals: m.meals,
        }))}
        grid={report.grid}
        dayTotals={report.dayTotals}
        totals={report.totals}
        today={today}
        myMemberId={member.id}
        isManager={member.isManager}
        isOpen={month.status === "open"}
        cutoffs={cutoffs}
        now={new Date().toISOString()}
      />
    </div>
  );
}
