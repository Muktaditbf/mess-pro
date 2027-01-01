import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { ActivityList } from "@/components/activity-list";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { isSuperAdmin } from "@/lib/super-admin";
import { PageSkeleton } from "@/components/page-skeleton";
import { Link } from "@/i18n/navigation";
import { KINDS, type Kind } from "@/lib/activity";
import { initials, requireMember } from "@/lib/auth";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mess/activity">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "activityPage" });
  return { title: t("title") };
}

export default async function ActivityPage({
  params,
  searchParams,
}: PageProps<"/[locale]/mess/activity">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ActivityContent locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function ActivityContent({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/mess/activity">["searchParams"];
}) {
  "use cache: private"; // kept only in this person's browser, so links can load it before the tap
  const session = await requireMember(locale);
  const t = await getTranslations("activityPage");
  const query = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const kind = (Object.keys(KINDS) as Kind[]).find(
    (k) => k === one(query.kind),
  );
  const actor = one(query.person);
  const page = Math.max(0, Number(one(query.page) ?? 0) || 0);

  const href = (patch: Record<string, string | undefined>) => {
    const next = { kind, person: actor, ...patch };
    const params = new URLSearchParams(
      Object.entries(next).filter((e): e is [string, string] => Boolean(e[1])),
    );
    const qs = params.toString();
    return `/mess/activity${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={session.member.messName}
        initials={initials(session.member.displayName)}
      />
      <SectionTabs
        section="mess"
        isManager={session.member.isManager}
        isOwner={isSuperAdmin(session.email)}
      />
      <p className="max-w-prose text-[15px] text-ink-muted">{t("intro")}</p>

      <nav aria-label={t("kind")} className="-mx-1 flex flex-wrap gap-2">
        {([undefined, ...Object.keys(KINDS)] as (Kind | undefined)[]).map(
          (k) => (
            <Link
              key={k ?? "all"}
              href={href({ kind: k, page: undefined })}
              aria-current={k === kind ? "page" : undefined}
              className={cn(
                "flex h-11 items-center rounded-full border border-line px-4 text-[15px] font-medium transition-colors hover:bg-accent",
                "aria-[current=page]:border-night aria-[current=page]:bg-night aria-[current=page]:text-on-night",
              )}
            >
              {t(k ?? "all")}
            </Link>
          ),
        )}
      </nav>

      <form className="flex flex-wrap items-end gap-2" action="">
        {kind && <input type="hidden" name="kind" value={kind} />}
        <label className="flex flex-col gap-2 text-sm font-medium">
          {t("person")}
          <PersonSelect session={session} actor={actor} />
        </label>
        <button
          type="submit"
          className="h-12 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium transition-colors hover:bg-accent"
        >
          {t("kind")}
        </button>
      </form>

      <ActivityList
        session={session}
        limit={PAGE_SIZE}
        offset={page * PAGE_SIZE}
        kind={kind}
        actor={actor}
      />

      <div className="flex flex-wrap gap-2">
        {page > 0 && (
          <Link
            href={href({ page: undefined })}
            className="flex h-11 items-center rounded-full px-3 text-[15px] font-medium hover:bg-accent"
          >
            {t("newest")}
          </Link>
        )}
        <Link
          href={href({ page: String(page + 1) })}
          className="flex h-11 items-center rounded-full px-3 text-[15px] font-medium hover:bg-accent"
        >
          {t("older")}
        </Link>
      </div>
    </div>
  );
}

/** Its own component, so the names and the list are read at the same time. */
async function PersonSelect({
  session,
  actor,
}: {
  session: Awaited<ReturnType<typeof requireMember>>;
  actor?: string;
}) {
  const t = await getTranslations("activityPage");
  const { data: people } = await session.supabase
    .from("mess_members")
    .select("user_id, display_name")
    .eq("mess_id", session.member.messId)
    .not("user_id", "is", null)
    .order("sort_order");
  return (
    <select
      name="person"
      defaultValue={actor ?? ""}
      className="h-12 min-w-56 rounded-[14px] border border-line bg-surface px-3 text-[16px]"
    >
      <option value="">{t("everyone")}</option>
      {(people ?? []).map((p) => (
        <option key={p.user_id} value={p.user_id!}>
          {p.display_name}
        </option>
      ))}
    </select>
  );
}
