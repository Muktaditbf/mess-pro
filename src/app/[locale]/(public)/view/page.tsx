import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { loadMonth, monthKey } from "@/lib/data";
import { dhakaToday, formatMonth } from "@/lib/format";
import { cleanViewCode, isViewCode } from "@/lib/guest-view";
import { buildMonthReport } from "@/lib/month-report";
import { buildSheetRows } from "@/lib/month-report/sheet";
import { sheetLabels } from "@/lib/sheet-labels";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { SheetTables } from "./sheet-tables";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/view">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "guestView" });
  // Never in search results: the code is the only key.
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** Guest view: /view asks for a code; /view?code=… shows that mess's month, read-only, without an account. */
export default async function GuestViewPage({
  params,
  searchParams,
}: PageProps<"/[locale]/view">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense>
      <CodeOrView locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function CodeOrView({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/view">["searchParams"];
}) {
  const query = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const typed = one(query.code);
  if (typed === undefined) return <EnterCode locale={locale} />;
  const code = cleanViewCode(typed);
  if (!isViewCode(code)) return <EnterCode locale={locale} typed={typed} />;
  return <GuestView locale={locale} code={code} wanted={one(query.m)} />;
}

async function EnterCode({
  locale,
  typed,
}: {
  locale: string;
  typed?: string;
}) {
  const t = await getTranslations("guestView");
  return (
    <div className="mx-auto w-full max-w-sm pt-8 sm:pt-16">
      <h1 className="font-heading text-[28px] font-semibold">
        {t("enterTitle")}
      </h1>
      <p className="mt-2 text-[16px] text-ink-muted">{t("enterIntro")}</p>
      <CodeForm locale={locale} typed={typed} />
    </div>
  );
}

/** A plain GET form: works without JavaScript. */
async function CodeForm({ locale, typed }: { locale: string; typed?: string }) {
  const t = await getTranslations("guestView");
  const wrong = typed !== undefined;
  return (
    <form
      method="get"
      action={`/${locale}/view`}
      className="mt-6 flex flex-col gap-4"
    >
      <div>
        <Label htmlFor="view-code">{t("code")}</Label>
        <Input
          id="view-code"
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={14}
          defaultValue={typed ?? ""}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? "view-code-error" : undefined}
          className="mt-2 font-heading text-[20px] tracking-[0.15em] uppercase"
        />
        {wrong && (
          <p
            id="view-code-error"
            role="alert"
            className="mt-2 text-[14px] text-chili"
          >
            {t("badCode")}
          </p>
        )}
      </div>
      <Button type="submit">{t("open")}</Button>
    </form>
  );
}

/**
 * A mess's month, read-only, for anyone with its guest view code: the same tables as the mess's Google Sheet
 * (summary, balances, meal sheet, bazar, bills, deposits), without transaction ids. No phone numbers, emails or
 * receipts are in them. Read on the server with the service key; the code is checked first.
 */
async function GuestView({
  locale,
  code,
  wanted,
}: {
  locale: string;
  code: string;
  wanted: string | undefined;
}) {
  const t = await getTranslations("guestView");
  const admin = createAdminClient();
  const { data: mess } = isViewCode(code)
    ? await admin
        .from("messes")
        .select("id, name, disabled")
        .eq("view_code", code)
        .maybeSingle()
    : { data: null };
  if (!mess || mess.disabled) {
    return (
      <div className="mx-auto w-full max-w-sm pt-8 sm:pt-16">
        <h1 className="font-heading text-[28px] font-semibold">
          {t("notFound")}
        </h1>
        <p className="mt-2 text-[16px] text-ink-muted">{t("notFoundHint")}</p>
        <CodeForm locale={locale} />
      </div>
    );
  }

  const { data: months } = await admin
    .from("months")
    .select("id, year, month, status")
    .eq("mess_id", mess.id)
    .order("year", { ascending: false })
    .order("month", { ascending: false })
    .throwOnError();
  const thisMonth = dhakaToday().slice(0, 7);
  const month =
    (months ?? []).find((m) => monthKey(m) === wanted) ??
    (months ?? []).find((m) => monthKey(m) <= thisMonth) ??
    months?.[0];
  if (!month) {
    return <p className="pt-8 text-[16px] text-ink-muted">{t("empty")}</p>;
  }

  const tc = await getTranslations({ locale, namespace: "categories" });
  const raw = await loadMonth(admin, mess.id, month, (c) =>
    c.key ? tc(c.key as "rent") : (c.name ?? ""),
  );
  const report = buildMonthReport(raw, { now: new Date() });
  const names = Object.fromEntries(raw.members.map((m) => [m.id, m.name]));
  const labels = await sheetLabels(locale, mess.name, month, "excel");
  const sheet = buildSheetRows(report, names, labels);

  return (
    <div className="flex flex-col gap-6 pt-4">
      <div>
        <p className="text-[14px] text-ink-muted">{t("readOnly")}</p>
        <h1 className="mt-1 font-heading text-[28px] font-semibold">
          {mess.name}
        </h1>
      </div>
      {(months ?? []).length > 1 && (
        <nav aria-label={t("months")} className="flex flex-wrap gap-2">
          {(months ?? []).map((m) => (
            <Link
              key={m.id}
              href={`/view?code=${code}&m=${monthKey(m)}`}
              aria-current={m.id === month.id ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center rounded-full border border-line px-4 text-[15px] font-medium",
                m.id === month.id && "border-ink bg-ink text-surface",
              )}
            >
              {formatMonth(m.year, m.month, locale)}
            </Link>
          ))}
        </nav>
      )}
      <SheetTables sheet={sheet} locale={locale} hide={[labels.trxId]} />
    </div>
  );
}
