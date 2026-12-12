import type { Metadata } from "next";
import {
  Banknote,
  ChevronRight,
  Moon,
  ReceiptText,
  Sheet,
  ShoppingBasket,
  Sunrise,
  UserPlus,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { ActivityList } from "@/components/activity-list";
import { MadeBy } from "@/components/made-by";
import { MealRequests } from "@/components/meal-requests";
import { MonthOverview } from "@/components/month-overview";
import { TodayMeals } from "@/components/today-meals";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { Link } from "@/i18n/navigation";
import { initials, requireMember } from "@/lib/auth";
import {
  balanceTone,
  balanceWord,
  formatCount,
  formatLongDate,
  formatMonth,
  formatShortDate,
  formatTaka,
  formatTime,
} from "@/lib/format";
import { addDays, isLocked } from "@/lib/meals/cutoff";
import { monthKey } from "@/lib/data";
import { pendingMealRequests } from "@/lib/meal-requests";
import { loadReport } from "@/lib/report";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/today">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "today" });
  return { title: t("title") };
}

export default async function TodayPage({
  params,
}: PageProps<"/[locale]/today">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TodayContent locale={locale} />
    </Suspense>
  );
}

async function TodayContent({ locale }: { locale: string }) {
  const session = await requireMember(locale);
  const { supabase, member } = session;
  const { report, cutoffs, today, months } = await loadReport(session);
  const t = await getTranslations("today");

  const now = new Date();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const [{ data: myRows }, { data: duty }, { data: messRow }] =
    await Promise.all([
      supabase
        .from("meals")
        .select(
          "date, breakfast, dinner, guest_breakfast, guest_dinner, breakfast_set, dinner_set",
        )
        .eq("member_id", member.id)
        .in("date", week)
        .throwOnError(),
      supabase
        .from("bazar_duty")
        .select("date, member_id")
        .eq("mess_id", member.messId)
        .gte("date", today)
        .order("date")
        .limit(2)
        .throwOnError(),
      supabase
        .from("messes")
        .select("whatsapp_link")
        .eq("id", member.messId)
        .single()
        .throwOnError(),
    ]);
  const rowFor = (date: string) => myRows?.find((r) => r.date === date);
  // Changes waiting for approval: managers see everyone's, members their own.
  const requests = (await pendingMealRequests(session, member.messId)).filter(
    (r) => member.isManager || r.memberId === member.id,
  );
  const askedFor = (date: string, meal: "breakfast" | "dinner") => {
    const change = requests.find(
      (r) => r.memberId === member.id && r.kind === "day" && r.date === date,
    )?.change;
    const row = rowFor(date);
    if (!change) return undefined;
    const asked = { value: change[meal], guests: change[`guest_${meal}`] };
    // A day's request holds both meals; only the meal it changes is "waiting".
    return row &&
      (asked.value ?? Number(row[meal])) === Number(row[meal]) &&
      (asked.guests ?? row[`guest_${meal}`]) === row[`guest_${meal}`]
      ? undefined
      : asked;
  };
  const weekday = (date: string) =>
    new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
      // Bangla short names (বৃহস্পতি) don't fit seven across a phone; the narrow ones (বৃ) do.
      weekday: locale === "bn" ? "narrow" : "short",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  const nameOf = (id: string) =>
    report.members.find((m) => m.id === id)?.name ?? "";

  const me = report.members.find((m) => m.id === member.id);
  const myBalance = me?.ledger.balance ?? 0;
  const todayRows = Object.values(report.grid)
    .map((g) => g[today])
    .filter(Boolean);
  const cookBreakfast = todayRows.reduce(
    (a, r) => a + r.breakfast + r.guestBreakfast,
    0,
  );
  // Tomorrow's count helps plan the bazar; on a month's last day tomorrow is in next month's report, so it's left out.
  const tomorrow = addDays(today, 1);
  const tomorrowRows =
    tomorrow.slice(0, 7) === today.slice(0, 7)
      ? Object.values(report.grid)
          .map((g) => g[tomorrow])
          .filter(Boolean)
      : null;
  const countFor = (meal: "breakfast" | "dinner", rows: typeof todayRows) =>
    rows.reduce(
      (a, r) =>
        a +
        (meal === "breakfast"
          ? r.breakfast + r.guestBreakfast
          : r.dinner + r.guestDinner),
      0,
    );
  const cookDinner = todayRows.reduce(
    (a, r) => a + r.dinner + r.guestDinner,
    0,
  );
  // What a manager should look at: waiting entries, a finished month not closed yet, sheet edits, bills to collect.
  const { data: edits } = member.isManager
    ? await supabase
        .from("sheet_sync_state")
        .select("edits_draft_id")
        .eq("mess_id", member.messId)
        .not("edits_draft_id", "is", null)
        .limit(1)
        .maybeSingle()
    : { data: null };
  const unclosed = months.filter(
    (m) => m.status === "open" && monthKey(m) < today.slice(0, 7),
  );
  const billsOwed = Object.values(report.billDue).reduce((a, b) => a + b, 0);
  const myBillsOwed = report.billDue[member.id] ?? 0;
  const attention: {
    href: Parameters<typeof Link>[0]["href"];
    text: string;
    count?: number;
  }[] = member.isManager
    ? [
        ...(report.pendingCount > 0
          ? [
              {
                href: "/money",
                text: t("approvals", { count: report.pendingCount }),
                count: report.pendingCount,
              },
            ]
          : []),
        ...unclosed.map((m) => ({
          href: { pathname: "/money", query: { month: monthKey(m) } },
          text: t("attention.unclosed", {
            month: formatMonth(m.year, m.month, locale),
          }),
        })),
        ...(edits?.edits_draft_id
          ? [
              {
                href: {
                  pathname: "/mess/import",
                  query: { draft: edits.edits_draft_id },
                },
                text: t("attention.sheetEdits"),
              },
            ]
          : []),
        ...(billsOwed > 0
          ? [
              {
                href: "/money/bills",
                text: t("attention.billsOwed", {
                  amount: formatTaka(billsOwed, locale),
                }),
              },
            ]
          : []),
      ]
    : myBillsOwed > 0
      ? [
          {
            href: "/money/bills",
            text: t("attention.myBills", {
              amount: formatTaka(myBillsOwed, locale),
            }),
          },
        ]
      : [];
  const quick = [
    { href: "/add/bazar", label: t("quick.bazar"), icon: ShoppingBasket },
    { href: "/add/deposit", label: t("quick.deposit"), icon: Banknote },
    { href: "/add/guest", label: t("quick.guest"), icon: UserPlus },
    ...(member.isManager
      ? [{ href: "/add/bill", label: t("quick.bill"), icon: ReceiptText }]
      : []),
    { href: "/meals/sheet", label: t("quick.sheet"), icon: Sheet },
    { href: "/money/bills", label: t("quick.bills"), icon: ReceiptText },
  ];
  const todayDuty = duty?.find((d) => d.date === today);
  const nextDuty = duty?.find((d) => d.date > today);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={member.messName}
        subtitle={formatLongDate(today, locale)}
        initials={initials(member.displayName)}
      />

      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,280px)] md:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:gap-12">
        <div className="flex flex-col gap-8">
          <section
            aria-labelledby="balance-heading"
            className="rounded-block border border-line bg-surface p-5 shadow-raised"
          >
            <h2 id="balance-heading" className="text-[15px] text-ink-muted">
              {t("balance.heading")}
            </h2>
            <p
              className={cn(
                "mt-1 flex flex-wrap items-baseline gap-x-3",
                balanceTone(myBalance),
              )}
            >
              <span className="font-heading text-[40px] leading-none font-bold tracking-tight tabular-nums">
                {formatTaka(myBalance, locale, { sign: true })}
              </span>
              <span className="text-[16px] font-medium">
                {t(`balance.${balanceWord(myBalance)}`)}
              </span>
            </p>
            <p className="mt-2 text-[15px] text-ink-muted">
              {t("balance.summary", {
                meals: formatCount(me?.meals.total ?? 0, locale),
                rate: formatTaka(Math.round(report.ledger.mealRate), locale),
              })}
            </p>
          </section>

          <TodayMeals
            days={(["today", "tomorrow"] as const).flatMap((which) => {
              const date = which === "today" ? today : addDays(today, 1);
              const row = rowFor(date);
              if (!row) return [];
              const state = (meal: "breakfast" | "dinner") => ({
                value: Number(row[meal]),
                guests:
                  meal === "breakfast" ? row.guest_breakfast : row.guest_dinner,
                regular: !row[`${meal}_set`],
                locked: isLocked(date, meal, cutoffs, now),
                asked: askedFor(date, meal),
              });
              return [
                {
                  date,
                  which,
                  meals: {
                    breakfast: state("breakfast"),
                    dinner: state("dinner"),
                  },
                },
              ];
            })}
            memberId={member.id}
            memberName={me?.name ?? member.displayName}
            isManager={member.isManager}
            lockTimes={{
              breakfast: formatTime(cutoffs.breakfast.slice(0, 5), locale),
              dinner: formatTime(cutoffs.dinner.slice(0, 5), locale),
            }}
            groupLink={messRow.whatsapp_link}
          />

          <nav aria-label={t("quick.label")}>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-3 lg:grid-cols-6">
              {quick.map(({ href, label, icon: Icon }) => (
                <li key={href + label}>
                  <Link
                    href={href}
                    className="flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-block border border-line bg-surface px-1 py-2 text-center text-[13px] leading-tight font-medium transition-colors hover:bg-accent"
                  >
                    <Icon
                      className="size-5 text-ink-muted"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <MealRequests
            requests={requests}
            names={Object.fromEntries(
              report.members.map((m) => [m.id, m.name]),
            )}
            isManager={member.isManager}
          />

          {attention.length > 0 && (
            <section aria-labelledby="attention-heading">
              <h2
                id="attention-heading"
                className="font-heading text-[20px] font-semibold"
              >
                {t(member.isManager ? "attention.heading" : "attention.yours")}
              </h2>
              <ul className="mt-2 flex flex-col gap-2">
                {attention.map((item) => (
                  <li key={item.text}>
                    <Link
                      href={item.href}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-block bg-surface px-4 text-[16px] font-medium shadow-raised transition-colors hover:bg-accent"
                    >
                      <span className="flex items-center gap-3">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-turmeric font-heading text-[14px] font-bold text-on-turmeric tabular-nums">
                          {item.count !== undefined
                            ? formatCount(item.count, locale)
                            : "!"}
                        </span>
                        {item.text}
                      </span>
                      <ChevronRight
                        className="size-5 shrink-0 text-ink-muted"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <MonthOverview
            locale={locale}
            report={report}
            memberId={member.id}
            today={today}
          />

          <section aria-labelledby="week-heading">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="week-heading"
                className="font-heading text-[20px] font-semibold"
              >
                {t("week.heading")}
              </h2>
              <Link
                href="/meals/sheet"
                className="inline-flex h-11 items-center gap-1 rounded-full px-3 text-[15px] font-medium hover:bg-accent"
              >
                {t("week.change")}
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </div>
            <ul className="mt-2 grid grid-cols-7 gap-1.5">
              {week.map((date) => {
                const row = rowFor(date);
                const mark = (meal: "breakfast" | "dinner") => {
                  if (!row) return "–";
                  const v = Number(row[meal]);
                  return v === 1 ? "✓" : v === 0.5 ? "½" : "✗";
                };
                return (
                  <li
                    key={date}
                    className="flex flex-col items-center gap-1 rounded-[14px] border border-line bg-surface py-2 text-[13px]"
                  >
                    <span className="font-medium">{weekday(date)}</span>
                    <span
                      aria-label={`${t("meals.breakfast")}: ${mark("breakfast")}`}
                      className="flex items-center gap-1"
                    >
                      <Sunrise className="size-3.5 text-sun" aria-hidden />
                      {mark("breakfast")}
                    </span>
                    <span
                      aria-label={`${t("meals.dinner")}: ${mark("dinner")}`}
                      className="flex items-center gap-1"
                    >
                      <Moon className="size-3.5 text-moon" aria-hidden />
                      {mark("dinner")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside className="flex flex-col gap-8">
          <section aria-labelledby="cooking-heading">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="cooking-heading"
                className="font-heading text-[20px] font-semibold"
              >
                {t("cooking.heading")}
              </h2>
              {tomorrowRows && (
                <span className="flex text-[13px] font-medium text-ink-muted">
                  <span className="w-16 text-right">{t("cooking.today")}</span>
                  <span className="w-20 text-right">
                    {t("cooking.tomorrow")}
                  </span>
                </span>
              )}
            </div>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {(
                [
                  ["breakfast", Sunrise, cookBreakfast],
                  ["dinner", Moon, cookDinner],
                ] as const
              ).map(([meal, Icon, count]) => (
                <li key={meal} className="flex h-14 items-center gap-3">
                  <Icon
                    className="size-5 text-ink-muted"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <span className="flex-1 text-[16px]">
                    {t(`meals.${meal}`)}
                  </span>
                  <span
                    className={cn(
                      "font-heading text-[22px] font-semibold tabular-nums",
                      tomorrowRows && "w-16 text-right",
                    )}
                  >
                    {formatCount(count, locale)}
                  </span>
                  {tomorrowRows && (
                    <span className="w-20 text-right font-heading text-[18px] text-ink-muted tabular-nums">
                      {formatCount(countFor(meal, tomorrowRows), locale)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <Link
              href="/meals/sheet"
              className="mt-1 -ml-3 inline-flex h-11 items-center gap-1 rounded-full px-3 text-[15px] font-medium transition-colors hover:bg-accent"
            >
              {t("seeMeals")}
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </section>

          <section aria-labelledby="bazar-heading">
            <h2
              id="bazar-heading"
              className="font-heading text-[20px] font-semibold"
            >
              {t("bazar.heading")}
            </h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {todayDuty || nextDuty ? (
                <>
                  {todayDuty && (
                    <li className="flex h-14 items-center gap-3">
                      <ShoppingBasket
                        className="size-5 text-ink-muted"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      <span className="text-[16px] font-medium">
                        {t("bazar.today", {
                          name: nameOf(todayDuty.member_id),
                        })}
                      </span>
                    </li>
                  )}
                  {nextDuty && (
                    <li className="flex h-14 items-center gap-3 text-[15px] text-ink-muted">
                      <ShoppingBasket
                        className="size-5"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      {t("bazar.next", {
                        name: nameOf(nextDuty.member_id),
                        date: formatShortDate(nextDuty.date, locale),
                      })}
                    </li>
                  )}
                </>
              ) : (
                <li className="flex h-14 items-center text-[15px] text-ink-muted">
                  {t("noDuty")}
                </li>
              )}
            </ul>
          </section>
          <section aria-labelledby="balances-heading">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="balances-heading"
                className="font-heading text-[20px] font-semibold"
              >
                {t("balances.heading")}
              </h2>
              <Link
                href="/money/balances"
                className="-mr-3 flex h-11 items-center rounded-full px-3 text-[15px] font-medium transition-colors hover:bg-accent"
              >
                {t("balances.seeAll")}
              </Link>
            </div>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {report.members.map((m) => (
                <li
                  key={m.id}
                  className="flex min-h-16 items-center gap-3 py-2"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent font-heading text-[14px] font-semibold">
                    {initials(m.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[16px] font-medium">
                      {m.name}
                    </span>
                    <span className="text-[13px] text-ink-muted">
                      {t("balances.meals", {
                        count: formatCount(m.meals.total, locale),
                      })}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex flex-col items-end",
                      balanceTone(m.ledger.balance),
                    )}
                  >
                    <span className="font-heading text-[18px] font-semibold tabular-nums">
                      {formatTaka(m.ledger.balance, locale, { sign: true })}
                    </span>
                    <span className="text-[12px]">
                      {t(`balance.${balanceWord(m.ledger.balance)}`)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="activity-heading">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="activity-heading"
                className="font-heading text-[20px] font-semibold"
              >
                {t("activity.heading")}
              </h2>
              <Link
                href="/mess/activity"
                className="-mr-3 flex h-11 items-center rounded-full px-3 text-[15px] font-medium transition-colors hover:bg-accent"
              >
                {t("balances.seeAll")}
              </Link>
            </div>
            <Suspense
              fallback={
                <div className="mt-2 h-40 animate-pulse rounded-block bg-line/60 motion-reduce:animate-none" />
              }
            >
              <ActivityList session={session} limit={5} />
            </Suspense>
          </section>
        </aside>
      </div>
      <MadeBy label={t("madeBy")} />
    </div>
  );
}
