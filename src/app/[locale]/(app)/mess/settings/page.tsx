import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { isSuperAdmin } from "@/lib/super-admin";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireManager } from "@/lib/auth";
import { billCategories } from "@/lib/people";
import { serviceAccount } from "@/lib/sheets/google";
import { BillTypes, GoogleSheetSettings, SettingsForm } from "./settings-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mess/settings">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });
  return { title: t("title") };
}

export default async function SettingsPage({
  params,
}: PageProps<"/[locale]/mess/settings">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsContent locale={locale} />
    </Suspense>
  );
}

async function SettingsContent({ locale }: { locale: string }) {
  "use cache: private"; // kept only in this person's browser, so links can load it before the tap
  const session = await requireManager(locale);
  const { supabase, member } = session;
  const t = await getTranslations("settings");
  const [categories, { data: mess }, { data: edits }] = await Promise.all([
    billCategories(session, member.messId),
    supabase
      .from("messes")
      .select(
        "name, address, breakfast_cutoff, dinner_cutoff, bills_mode, whatsapp_link, sheet_id, sheet_status, sheet_synced_at",
      )
      .eq("id", member.messId)
      .single()
      .throwOnError(),
    supabase
      .from("sheet_sync_state")
      .select("edits_draft_id")
      .eq("mess_id", member.messId)
      .not("edits_draft_id", "is", null)
      .limit(1)
      .maybeSingle(),
  ]);

  return (
    <div className="flex flex-col gap-8">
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
      <SettingsForm
        name={mess?.name ?? ""}
        address={mess?.address ?? ""}
        breakfastCutoff={(mess?.breakfast_cutoff ?? "22:00").slice(0, 5)}
        dinnerCutoff={(mess?.dinner_cutoff ?? "15:00").slice(0, 5)}
        billsMode={mess.bills_mode === "pool" ? "pool" : "separate"}
        whatsappLink={mess.whatsapp_link ?? ""}
      />
      <BillTypes categories={categories} />
      <GoogleSheetSettings
        serviceEmail={serviceAccount()?.email ?? null}
        sheetId={mess?.sheet_id ?? null}
        status={
          (mess?.sheet_status ?? "disconnected") as
            "disconnected" | "connected" | "error" | "edited"
        }
        syncedAt={mess?.sheet_synced_at ?? null}
        now={new Date().toISOString()}
        editsDraftId={edits?.edits_draft_id ?? null}
      />
    </div>
  );
}
