import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import {
  getBillsMode,
  getCutoffs,
  listMonths,
  monthKey,
  pickMonth,
} from "@/lib/data";
import { dhakaToday } from "@/lib/format";
import { activePeople, billCategories } from "@/lib/people";
import { AddForm } from "./add-form";

const KINDS = ["bazar", "deposit", "bill", "guest"] as const;
type Kind = (typeof KINDS)[number];
const titleKey = {
  bazar: "addBazar",
  deposit: "addDeposit",
  bill: "addBill",
  guest: "addGuest",
} as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/add/[kind]">): Promise<Metadata> {
  const { locale, kind } = await params;
  const t = await getTranslations({ locale, namespace: "forms" });
  return KINDS.includes(kind as Kind)
    ? { title: t(titleKey[kind as Kind]) }
    : {};
}

export function generateStaticParams() {
  return KINDS.map((kind) => ({ kind }));
}

export default async function AddPage({
  params,
}: PageProps<"/[locale]/add/[kind]">) {
  const { locale, kind } = await params;
  if (!KINDS.includes(kind as Kind)) notFound();
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AddContent locale={locale} kind={kind as Kind} />
    </Suspense>
  );
}

async function AddContent({ locale, kind }: { locale: string; kind: Kind }) {
  const session = await requireMember(locale);
  const { member, supabase } = session;
  const t = await getTranslations("forms");
  const [people, categories, cutoffs, listed, billsMode] = await Promise.all([
    activePeople(session, member.messId),
    kind === "bill"
      ? billCategories(session, member.messId)
      : Promise.resolve([]),
    getCutoffs(supabase, member.messId),
    listMonths(supabase, member.messId),
    getBillsMode(supabase, member.messId),
  ]);
  // This month normally exists already (nightly job); create it only if it doesn't.
  const thisMonth = dhakaToday().slice(0, 7);
  const months = listed.some((m) => monthKey(m) === thisMonth)
    ? listed
    : await supabase
        .rpc("ensure_months", { p_mess_id: member.messId })
        .then(() => listMonths(supabase, member.messId));
  const month = pickMonth(months, undefined);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-8">
      <PageHeader
        title={t(titleKey[kind])}
        subtitle={member.messName}
        initials={initials(member.displayName)}
      />
      {kind === "bill" && !member.isManager ? (
        <p className="text-[16px] text-ink-muted">{t("managersOnly")}</p>
      ) : (
        <AddForm
          kind={kind}
          people={people}
          categories={categories}
          myMemberId={member.id}
          isManager={member.isManager}
          today={dhakaToday()}
          monthId={month?.id ?? ""}
          cutoffs={cutoffs}
          billsMode={billsMode}
        />
      )}
    </div>
  );
}
