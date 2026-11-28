import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import { MealRequests } from "@/components/meal-requests";
import { dhakaToday } from "@/lib/format";
import { pendingMealRequests } from "@/lib/meal-requests";
import { AwayForm, RegularMeals } from "./my-meals";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/meals">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "mealsPage" });
  return { title: t("title") };
}

export default async function MealsPage({
  params,
}: PageProps<"/[locale]/meals">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MealsContent locale={locale} />
    </Suspense>
  );
}

async function MealsContent({ locale }: { locale: string }) {
  const session = await requireMember(locale);
  const { member, supabase } = session;
  const today = dhakaToday();
  const t = await getTranslations("mealsPage");
  const { data: me } = await supabase
    .from("mess_members")
    .select("default_breakfast, default_dinner")
    .eq("id", member.id)
    .single()
    .throwOnError();
  const requests = (await pendingMealRequests(session, member.messId)).filter(
    (r) => member.isManager || r.memberId === member.id,
  );
  const mine = requests.find(
    (r) => r.memberId === member.id && r.kind === "default",
  )?.change;
  const askedDefaults = mine
    ? {
        breakfast: Boolean(mine.default_breakfast),
        dinner: Boolean(mine.default_dinner),
      }
    : undefined;
  const { data: people } = await supabase
    .from("mess_members")
    .select("id, display_name")
    .eq("mess_id", member.messId);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={t("title")}
        subtitle={member.messName}
        initials={initials(member.displayName)}
      />
      <SectionTabs section="meals" isManager={member.isManager} />

      <div className="grid gap-10 lg:grid-cols-2">
        <RegularMeals
          key={JSON.stringify(askedDefaults ?? null)}
          memberId={member.id}
          breakfast={me?.default_breakfast ?? true}
          dinner={me?.default_dinner ?? true}
          asked={askedDefaults}
        />
        <AwayForm memberId={member.id} today={today} />
      </div>

      <MealRequests
        requests={requests}
        names={Object.fromEntries(
          (people ?? []).map((p) => [p.id, p.display_name]),
        )}
        isManager={member.isManager}
      />
    </div>
  );
}
