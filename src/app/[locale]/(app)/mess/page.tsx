import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { isSuperAdmin } from "@/lib/super-admin";
import { PageSkeleton } from "@/components/page-skeleton";
import { initials, requireMember } from "@/lib/auth";
import { dhakaToday } from "@/lib/format";
import { signOut } from "../../(public)/login/actions";
import {
  AddOfflineMember,
  DeleteAccount,
  EmailInvites,
  GuestViewCard,
  InviteCard,
  JoinRequests,
  LeaveMess,
  UsefulNumbers,
  MemberList,
} from "./mess-client";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mess">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dock" });
  return { title: t("mess") };
}

export default async function MessPage({
  params,
}: PageProps<"/[locale]/mess">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MessContent locale={locale} />
    </Suspense>
  );
}

async function MessContent({ locale }: { locale: string }) {
  const { supabase, member, email } = await requireMember(locale);
  const t = await getTranslations("messPage");
  const tc = await getTranslations("common");
  const today = dhakaToday();

  const [
    { data: members },
    { data: requests },
    { data: invites },
    { data: contacts },
    { data: messRow },
  ] = await Promise.all([
    supabase
      .from("mess_members")
      .select(
        "id, user_id, display_name, role, joined_on, left_on, default_breakfast, default_dinner",
      )
      .eq("mess_id", member.messId)
      .or(`left_on.is.null,left_on.gte.${today}`)
      .order("sort_order")
      .order("joined_on")
      .throwOnError(),
    member.isManager
      ? supabase
          .from("join_requests")
          .select("id, display_name")
          .eq("mess_id", member.messId)
          .eq("status", "pending")
          .order("created_at")
      : Promise.resolve({
          data: [] as { id: string; display_name: string }[],
        }),
    member.isManager
      ? supabase
          .from("mess_invites")
          .select("id, email, display_name, role")
          .eq("mess_id", member.messId)
          .order("created_at")
      : Promise.resolve({
          data: [] as {
            id: string;
            email: string;
            display_name: string;
            role: string;
          }[],
        }),
    supabase
      .from("mess_contacts")
      .select("id, name, phone, is_cook")
      .eq("mess_id", member.messId)
      .order("is_cook", { ascending: false })
      .order("name"),
    supabase
      .from("messes")
      .select("view_code")
      .eq("id", member.messId)
      .maybeSingle(),
  ]);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={member.messName}
        initials={initials(member.displayName)}
      />
      <SectionTabs
        section="mess"
        isManager={member.isManager}
        isOwner={isSuperAdmin(email)}
      />

      {member.isManager && (requests?.length ?? 0) > 0 && (
        <JoinRequests
          requests={requests!}
          offline={(members ?? [])
            .filter((m) => !m.user_id && !m.left_on)
            .map((m) => ({ id: m.id, name: m.display_name }))}
        />
      )}

      <MemberList
        members={(members ?? []).map((m) => ({
          id: m.id,
          name: m.display_name,
          isManager: m.role === "manager",
          isOffline: m.user_id === null,
          isYou: m.id === member.id,
          joinedOn: m.joined_on,
          leftOn: m.left_on,
          defaultBreakfast: m.default_breakfast,
          defaultDinner: m.default_dinner,
        }))}
        canManage={member.isManager}
        today={today}
      />

      <UsefulNumbers contacts={contacts ?? []} canManage={member.isManager} />

      {member.isManager && (
        <>
          <InviteCard code={member.inviteCode} />
          <GuestViewCard code={messRow?.view_code ?? null} />
          <EmailInvites
            invites={invites ?? []}
            offline={(members ?? [])
              .filter((m) => !m.user_id && !m.left_on)
              .map((m) => ({ id: m.id, name: m.display_name }))}
          />
          <AddOfflineMember today={today} />
        </>
      )}

      <section aria-labelledby="account-heading">
        <h2
          id="account-heading"
          className="font-heading text-[20px] font-semibold"
        >
          {t("account")}
        </h2>
        {email && (
          <p className="mt-1 text-[15px] text-ink-muted">
            {t("signedInAs", { email })}
          </p>
        )}
        <div className="mt-4">
          <LeaveMess messName={member.messName} />
        </div>
        <form action={signOut} className="mt-6">
          <input type="hidden" name="locale" value={locale} />
          <button
            type="submit"
            className="-mx-2 flex min-h-12 items-center gap-3 rounded-block px-2 text-[16px] font-medium text-chili transition-colors hover:bg-accent"
          >
            <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
            {tc("signOut")}
          </button>
        </form>
        <DeleteAccount />
      </section>
    </div>
  );
}
