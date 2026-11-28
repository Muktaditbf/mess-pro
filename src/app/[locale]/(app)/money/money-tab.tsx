import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SectionHeader } from "@/components/section-header";
import { requireMember } from "@/lib/auth";
import { loadMoney } from "@/lib/money-page";

export type MoneyData = Awaited<ReturnType<typeof loadMoney>> & {
  session: Awaited<ReturnType<typeof requireMember>>;
};

/** The frame of a Money tab: header with tabs and month, then the tab's own content. */
export async function MoneyTab({
  locale,
  searchParams,
  path,
  titleKey,
  children,
}: {
  locale: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  path: string;
  titleKey: "deposits" | "costs" | "bills";
  children: (data: MoneyData) => ReactNode;
}) {
  const session = await requireMember(locale);
  const requested = (await searchParams).month;
  const data = await loadMoney(
    session,
    typeof requested === "string" ? requested : undefined,
  );
  const t = await getTranslations("tabs");
  return (
    <div className="flex flex-col gap-10">
      <SectionHeader
        title={t(titleKey)}
        member={session.member}
        section="money"
        month={{ path, months: data.months, current: data.month }}
      />
      {children({ ...data, session })}
    </div>
  );
}
