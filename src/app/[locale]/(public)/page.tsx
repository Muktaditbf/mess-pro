import { Calculator, Sheet, Soup } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MealTile } from "@/components/meal-tile";
import { Link } from "@/i18n/navigation";
import { formatTaka, formatTime } from "@/lib/format";

export default async function LandingPage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("landing");
  const tb = await getTranslations("today.balance");
  const tm = await getTranslations("today.meals");

  const points = [
    { icon: Soup, title: t("mealsTitle"), body: t("mealsBody") },
    { icon: Calculator, title: t("moneyTitle"), body: t("moneyBody") },
    { icon: Sheet, title: t("sheetTitle"), body: t("sheetBody") },
  ];

  return (
    <div className="grid flex-1 items-center gap-12 pt-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-20 lg:pt-12">
      <section>
        <h1 className="max-w-[16ch] font-heading text-[40px] leading-[1.1] font-bold text-balance sm:text-[52px]">
          {t("title")}
        </h1>
        <p className="mt-5 max-w-[56ch] text-[17px] text-ink-muted">
          {t("subtitle")}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href={{ pathname: "/login", query: { next: "/welcome/create" } }}
            className="inline-flex h-12 items-center rounded-[14px] bg-night px-6 text-[16px] font-medium text-on-night transition-opacity hover:opacity-90"
          >
            {t("create")}
          </Link>
          <Link
            href={{ pathname: "/login", query: { next: "/join" } }}
            className="inline-flex h-12 items-center rounded-[14px] border border-line bg-surface px-6 text-[16px] font-medium transition-colors hover:bg-accent"
          >
            {t("join")}
          </Link>
        </div>

        <ul className="mt-12 grid gap-6 sm:grid-cols-3 lg:mt-16">
          {points.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <Icon
                className="size-6 text-ink"
                strokeWidth={1.75}
                aria-hidden
              />
              <h2 className="mt-2 font-heading text-[18px] font-semibold">
                {title}
              </h2>
              <p className="mt-1 text-[15px] text-ink-muted">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* A live preview made of the real components, so visitors can tap the tiles. */}
      <section
        aria-label={t("screenshotAlt")}
        className="rounded-sheet bg-surface p-5 shadow-raised"
      >
        <p className="text-[15px] text-ink-muted">{tb("heading")}</p>
        <p className="mt-1 flex items-baseline gap-3 text-leaf">
          <span className="font-heading text-[36px] leading-none font-bold">
            {formatTaka(124000, locale, { sign: true })}
          </span>
          <span className="text-[15px] font-medium">{tb("getsBack")}</span>
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <MealTile
            meal="breakfast"
            dayLabel={tm("tomorrow")}
            value={1}
            guests={0}
            lockTime={formatTime("22:00", locale)}
          />
          <MealTile
            meal="dinner"
            dayLabel={tm("today")}
            value={0}
            guests={1}
            lockTime={formatTime("15:00", locale)}
          />
        </div>
      </section>
    </div>
  );
}
