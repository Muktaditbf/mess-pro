import type { Metadata } from "next";
import {
  Banknote,
  Check,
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
import { BalanceHero, MonthGlance } from "@/components/month-overview";
import { TodayMeals } from "@/components/today-meals";
import { PageHeader } from "@/components/page-header";
import { OverviewSkeleton } from "@/components/page-skeleton";
import { Link } from "@/i18n/navigation";
import { initials, requireMember } from "@/lib/auth";
import {
  balanceTone,
  balanceWord,
  dhakaToday,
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
    <Suspense fallback={<OverviewSkeleton />}>
      <TodayContent locale={locale} />
    </Suspense>
  );
}

async function TodayContent({ locale }: { locale: string }) {
  "use cache: private"; // kept only in this person's browser, so links can load it before the tap
  const session = await requireMember(locale);
  const { supabase, member } = session;
  const t = await getTranslations("today");

  const now = new Date();
  const today = dhakaToday();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  // Everything at once: each wait for the database is felt on every visit.
  const [
    { report, cutoffs, months },
    waitingMeals,
    { data: edits },
    { data: myRows },
    { data: duty },
    { data: messRow },
  ] = await Promise.all([
    loadReport(session),
    pendingMealRequests(session, member.messId),
    // Managers: changes made by hand in the Google Sheet.
    member.isManager
      ? supabase
          .from("sheet_sync_state")
          .select("edits_draft_id")
          .eq("mess_id", member.messId)
          .not("edits_draft_id", "is", null)
          .limit(1)
          .maybeSingle()
      : { data: null },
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
  const requests = waitingMeals.filter(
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
  const todayRows = Object.values(report.grid)
    .map((g) => g[today])
    .filter(Boolean);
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
  // What a manager should look at: waiting entries, a finished month not closed yet, sheet edits, bills to collect.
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
                href: "/money#approvals-heading",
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
  // Who owes most first, then who has extra money; the total is shown only when it truly equals the cash.
  const byBalance = [...report.members].sort(
    (a, b) => a.ledger.balance - b.ledger.balance,
  );
  const balancesMatchCash =
    report.members.reduce((a, m) => a + m.ledger.balance, 0) ===
    report.ledger.cashInHand;
  const todayDuty = duty?.find((d) => d.date === today);
  const nextDuty = duty?.find((d) => d.date > today);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={member.messName}
        subtitle={formatLongDate(today, locale)}
        initials={initials(member.displayName)}
      />

      {/* Most important first (the owner's design, 2026-12-13): money, then meals and actions, then the day-to-day. */}
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-6">
        <div className="md:col-start-1 md:row-start-1">
          <BalanceHero locale={locale} report={report} memberId={member.id} />
        </div>

        <section
          aria-labelledby="balances-heading"
          className="rounded-block border border-line bg-surface p-5 shadow-raised md:col-start-2 md:row-span-2 md:row-start-1"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="balances-heading"
              className="font-heading text-[18px] font-semibold"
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
          <ul className="mt-1 divide-y divide-line">
            {byBalance.map((m) => (
              <li key={m.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-heading text-[13px] font-semibold">
                  {initials(m.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium">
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
                  <span className="font-heading text-[17px] font-semibold tabular-nums">
                    {formatTaka(m.ledger.balance, locale, { sign: true })}
                  </span>
                  <span className="text-[12px]">
                    {t(`balance.${balanceWord(m.ledger.balance)}`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {balancesMatchCash && (
            <p className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-ink-muted">
              {t("balances.check")}
              <span className="flex items-center gap-1 font-semibold text-ink tabular-nums">
                {formatTaka(report.ledger.cashInHand, locale)}
                <Check className="size-4" aria-hidden />
              </span>
            </p>
          )}
        </section>

        <div className="md:col-start-1 md:row-start-2">
          <MonthGlance locale={locale} report={report} today={today} />
        </div>

        <div className="flex flex-col gap-8 md:col-start-1 md:row-start-3">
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

          <MealRequests
            requests={requests}
            names={Object.fromEntries(
              report.members.map((m) => [m.id, m.name]),
            )}
            isManager={member.isManager}
          />
        </div>

        <aside className="flex flex-col gap-6 md:col-start-2 md:row-start-3">
          <section
            aria-labelledby="kitchen-heading"
            className="rounded-block border border-line bg-surface p-5"
          >
            <h2
              id="kitchen-heading"
              className="font-heading text-[18px] font-semibold"
            >
              {t("kitchen.heading")}
            </h2>
            <dl className="mt-2 flex flex-col text-[15px]">
              {(
                [
                  ["cookingToday", todayRows],
                  ...(tomorrowRows
                    ? ([["cookingTomorrow", tomorrowRows]] as const)
                    : []),
                ] as const
              ).map(([key, rows]) => (
                <div
                  key={key}
                  className="flex min-h-10 flex-wrap items-center justify-between gap-x-3"
                >
                  <dt className="text-ink-muted">{t(`kitchen.${key}`)}</dt>
                  <dd className="font-semibold tabular-nums">
                    {t("meals.breakfast")}{" "}
                    {formatCount(countFor("breakfast", rows), locale)} ·{" "}
                    {t("meals.dinner")}{" "}
                    {formatCount(countFor("dinner", rows), locale)}
                  </dd>
                </div>
              ))}
              <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3">
                <dt className="text-ink-muted">{t("kitchen.bazarDuty")}</dt>
                <dd className="flex flex-col items-end py-1 text-right font-semibold">
                  {todayDuty || nextDuty ? (
                    <>
                      {todayDuty && (
                        <span>
                          {t("bazar.today", {
                            name: nameOf(todayDuty.member_id),
                          })}
                        </span>
                      )}
                      {nextDuty && (
                        <span className="font-normal text-ink-muted">
                          {t("bazar.next", {
                            name: nameOf(nextDuty.member_id),
                            date: formatShortDate(nextDuty.date, locale),
                          })}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-normal text-ink-muted">
                      {t("noDuty")}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section
            aria-labelledby="week-heading"
            className="rounded-block border border-line bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="week-heading"
                className="font-heading text-[18px] font-semibold"
              >
                {t("week.heading")}
              </h2>
              <Link
                href="/meals/sheet"
                className="-mr-3 inline-flex h-11 items-center gap-1 rounded-full px-3 text-[15px] font-medium hover:bg-accent"
              >
                {t("week.change")}
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </div>
            <ul className="mt-2 grid grid-cols-7 gap-1">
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
                    className="flex flex-col items-center gap-1 rounded-[12px] bg-ink/5 py-2 text-[13px]"
                  >
                    <span className="font-medium">{weekday(date)}</span>
                    <span
                      aria-label={`${t("meals.breakfast")}: ${mark("breakfast")}`}
                      className="flex items-center gap-0.5"
                    >
                      <Sunrise className="size-3.5 text-sun" aria-hidden />
                      {mark("breakfast")}
                    </span>
                    <span
                      aria-label={`${t("meals.dinner")}: ${mark("dinner")}`}
                      className="flex items-center gap-0.5"
                    >
                      <Moon className="size-3.5 text-moon" aria-hidden />
                      {mark("dinner")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            aria-labelledby="activity-heading"
            className="rounded-block border border-line bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="activity-heading"
                className="font-heading text-[18px] font-semibold"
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
