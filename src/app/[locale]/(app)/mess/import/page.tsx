import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { isSuperAdmin } from "@/lib/super-admin";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import { listMonths, monthKey } from "@/lib/data";
import { dhakaToday } from "@/lib/format";
import { serviceAccount } from "@/lib/sheets/google";
import { openDraft } from "@/actions/import";
import { ExportCard, ImportCard } from "./import-client";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mess/import">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "importPage" });
  return { title: t("title") };
}

export default async function ImportPage({
  params,
  searchParams,
}: PageProps<"/[locale]/mess/import">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ImportContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function ImportContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/mess/import">["searchParams"];
}) {
  const session = await requireMember(locale);
  const { member, supabase } = session;
  const t = await getTranslations("importPage");
  const months = await listMonths(supabase, member.messId);
  const current = dhakaToday().slice(0, 7);
  // ?draft=: hand edits found in the Google Sheet (linked from Settings and Today), ready to review.
  const draftId = (await searchParams).draft;
  const initial =
    member.isManager && typeof draftId === "string"
      ? await openDraft(draftId)
      : null;

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={t("title")}
        subtitle={member.messName}
        initials={initials(member.displayName)}
      />
      <SectionTabs
        section="mess"
        isManager={member.isManager}
        isOwner={isSuperAdmin(session.email)}
      />
      <ExportCard
        months={months
          .filter((m) => monthKey(m) <= current)
          .map((m) => ({
            key: monthKey(m),
            year: m.year,
            month: m.month,
            closed: m.status === "closed",
          }))}
      />
      {member.isManager ? (
        <ImportCard
          serviceEmail={serviceAccount()?.email ?? null}
          initial={initial?.ok ? initial : undefined}
        />
      ) : (
        <p className="max-w-prose text-[15px] text-ink-muted">
          {t("managersImport")}
        </p>
      )}
    </div>
  );
}
