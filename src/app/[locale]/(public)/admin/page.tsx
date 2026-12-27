import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireUser } from "@/lib/auth";
import { formatDate, formatWhen } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSuperAdmin } from "@/lib/super-admin";
import { DisableButton } from "./disable-button";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("title"), robots: { index: false } };
}

export default async function AdminPage({
  params,
}: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent locale={locale} />
    </Suspense>
  );
}

// shortcut: one query per mess for the last activity; switch to a SQL view when there are hundreds of messes.
async function AdminContent({ locale }: { locale: string }) {
  const session = await requireUser(locale);
  if (!isSuperAdmin(session.email)) notFound();
  const t = await getTranslations("admin");
  const admin = createAdminClient();
  const [{ data: messes }, { data: members }, { data: problems }] =
    await Promise.all([
      admin
        .from("messes")
        .select("id, name, created_at, disabled")
        .order("created_at", { ascending: false }),
      admin.from("mess_members").select("mess_id").is("left_on", null),
      admin
        .from("app_errors")
        .select("place, message, count, last_seen")
        .order("last_seen", { ascending: false })
        .limit(30),
    ]);
  const counts = new Map<string, number>();
  for (const m of members ?? [])
    counts.set(m.mess_id, (counts.get(m.mess_id) ?? 0) + 1);
  const last = new Map<string, string>();
  await Promise.all(
    (messes ?? []).map(async (m) => {
      const { data } = await admin
        .from("audit_log")
        .select("created_at")
        .eq("mess_id", m.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) last.set(m.id, data.created_at);
    }),
  );

  return (
    <div className="mx-auto w-full max-w-3xl pt-6">
      <h1 className="font-heading text-[28px] font-semibold">{t("title")}</h1>
      <h2 className="mt-6 font-heading text-[20px] font-semibold">
        {t("messes")}
      </h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {(messes ?? []).map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            <span className="flex flex-col">
              <span className="text-[16px] font-medium">
                {m.name}{" "}
                {m.disabled && (
                  <span className="text-[13px] text-chili">
                    ({t("disabled")})
                  </span>
                )}
              </span>
              <span className="text-[13px] text-ink-muted">
                {t("members", { count: counts.get(m.id) ?? 0 })},{" "}
                {t("created", {
                  date: formatDate(m.created_at.slice(0, 10), locale),
                })}
                ,{" "}
                {last.has(m.id)
                  ? t("lastActivity", {
                      when: formatWhen(last.get(m.id)!, locale),
                    })
                  : t("noActivity")}
              </span>
            </span>
            <DisableButton messId={m.id} disabled={m.disabled} />
          </li>
        ))}
      </ul>

      <h2 className="mt-10 font-heading text-[20px] font-semibold">
        {t("problems")}
      </h2>
      {!problems?.length ? (
        <p className="mt-2 text-[15px] text-ink-muted">{t("noProblems")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {problems.map((p) => (
            <li key={`${p.place} ${p.message}`} className="py-3">
              <p className="text-[15px] break-words">{p.message}</p>
              <p className="text-[13px] text-ink-muted">
                {p.place}, {t("problemCount", { count: p.count })},{" "}
                {formatWhen(p.last_seen, locale)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
