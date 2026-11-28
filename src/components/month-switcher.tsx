import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { monthKey, type MonthRow } from "@/lib/data";
import { formatMonth } from "@/lib/format";

/** Previous / next month links for pages that take ?month=YYYY-MM. `months` is newest first. */
export async function MonthSwitcher({
  path,
  months,
  current,
}: {
  path: string;
  months: MonthRow[];
  current: MonthRow;
}) {
  const locale = await getLocale();
  const t = await getTranslations("mealsPage");
  const i = months.findIndex((m) => m.id === current.id);
  const older = months[i + 1];
  const newer = months[i - 1];
  const link = (
    m: MonthRow | undefined,
    label: string,
    Icon: typeof ChevronLeft,
  ) =>
    m ? (
      <Link
        href={{ pathname: path, query: { month: monthKey(m) } }}
        aria-label={label}
        className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-accent"
      >
        <Icon className="size-5" aria-hidden />
      </Link>
    ) : (
      <span className="size-11" aria-hidden />
    );

  return (
    <div className="flex items-center gap-1">
      {link(older, t("prevMonth"), ChevronLeft)}
      <span className="min-w-40 text-center font-heading text-[18px] font-semibold">
        {formatMonth(current.year, current.month, locale)}
      </span>
      {link(newer, t("nextMonth"), ChevronRight)}
    </div>
  );
}
