"use client";

import { useLocale, useTranslations } from "next-intl";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MealTile } from "@/components/meal-tile";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { formatCount, formatDate, formatTime } from "@/lib/format";
import { isLocked, type Cutoffs } from "@/lib/meals/cutoff";
import { withEdits, type MealEdits } from "@/lib/meals/edits";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

type Cell = {
  breakfast: number;
  dinner: number;
  guestBreakfast: number;
  guestDinner: number;
  /** Not counted yet: nobody chose it and it hasn't locked (see buildMonthReport). */
  open: { breakfast: boolean; dinner: boolean };
};
type Totals = {
  breakfast: number;
  dinner: number;
  guests: number;
  total: number;
};

export type SheetProps = {
  days: string[];
  members: { id: string; name: string; meals: Totals }[];
  grid: Record<string, Record<string, Cell>>;
  dayTotals: Record<string, Totals>;
  totals: Totals;
  today: string;
  myMemberId: string;
  isManager: boolean;
  isOpen: boolean;
  cutoffs: Cutoffs;
  /** Server time (ISO), so locks match between the server render and the browser. */
  now: string;
};

export function MealSheet(serverProps: SheetProps) {
  const t = useTranslations("mealsPage");
  // A manager's taps change cells and totals at once; members' taps are requests, so their totals wait.
  const [edits, setEdits] = useState<MealEdits>({});
  const props = useMemo(
    () =>
      serverProps.isManager
        ? { ...serverProps, ...withEdits(serverProps, edits) }
        : serverProps,
    [serverProps, edits],
  );
  const onEdit = (
    memberId: string,
    date: string,
    meal: "breakfast" | "dinner",
    choice: { value: number; guests: number } | null,
  ) =>
    setEdits((all) => {
      const key = `${memberId}|${date}`;
      const day = { ...all[key] };
      if (choice) day[meal] = choice;
      else delete day[meal];
      return { ...all, [key]: day };
    });
  // "totals": one number per person per day, like a hand-kept sheet; "sheet": breakfast/dinner marks.
  const [view, setView] = useState<"totals" | "sheet" | "person">("totals");
  const [selected, setSelected] = useState<{
    memberId: string;
    date: string;
  } | null>(null);
  const now = useNow(props.now);

  const canEdit = useCallback(
    (memberId: string, date: string) => {
      if (!props.isOpen || !props.grid[memberId]?.[date]) return false;
      if (props.isManager) return true;
      if (memberId !== props.myMemberId) return false;
      return (
        !isLocked(date, "breakfast", props.cutoffs, now) ||
        !isLocked(date, "dinner", props.cutoffs, now)
      );
    },
    [props, now],
  );

  return (
    <section aria-labelledby="sheet-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="sheet-heading"
            className="font-heading text-[20px] font-semibold"
          >
            {t("sheet")}
          </h2>
          <p className="mt-1 max-w-prose text-[15px] text-ink-muted">
            {t("sheetHint")}{" "}
            {props.isOpen && t(props.isManager ? "managerHint" : "memberHint")}
          </p>
        </div>
        <div
          role="group"
          className="flex rounded-full border border-line bg-surface p-1"
        >
          {(["totals", "sheet", "person"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className="h-10 flex-auto rounded-full px-2 text-[13px] font-medium whitespace-nowrap text-ink-muted aria-pressed:bg-night aria-pressed:text-on-night sm:flex-none sm:px-4 sm:text-[15px]"
            >
              {t(
                v === "totals"
                  ? "viewTotals"
                  : v === "sheet"
                    ? "viewSheet"
                    : "viewPerson",
              )}
            </button>
          ))}
        </div>
      </div>

      <Totals {...props} />
      <p className="text-[13px] text-ink-muted">
        {t(view === "totals" ? "legendTotals" : "legend")}
      </p>

      {view !== "person" ? (
        <Grid {...props} mode={view} canEdit={canEdit} onSelect={setSelected} />
      ) : (
        <PersonView {...props} canEdit={canEdit} onSelect={setSelected} />
      )}

      <CellEditor
        {...props}
        selected={selected}
        onClose={() => setSelected(null)}
        onEdit={onEdit}
      />
    </section>
  );
}

function Totals({ members, totals }: SheetProps) {
  const t = useTranslations("mealsPage");
  const locale = useLocale();
  return (
    <div aria-labelledby="totals-heading">
      <h3 id="totals-heading" className="text-[15px] font-semibold">
        {t("totalsHeading")}
      </h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {members.map((m) => (
          <li
            key={m.id}
            className="flex items-baseline gap-2 rounded-full bg-surface px-3 py-1.5 shadow-raised"
          >
            <span className="text-[14px]">{m.name}</span>
            <span className="font-heading text-[17px] font-semibold tabular-nums">
              {formatCount(m.meals.total, locale)}
            </span>
          </li>
        ))}
        <li className="flex items-baseline gap-2 rounded-full bg-night px-3 py-1.5 text-on-night">
          <span className="text-[14px]">{t("grandTotal")}</span>
          <span className="font-heading text-[17px] font-semibold tabular-nums">
            {formatCount(totals.total, locale)}
          </span>
        </li>
      </ul>
    </div>
  );
}

/** A person's meals that day as one number (2, 1.5, ½), the way a mess sheet writes it. */
function DayTotal({ cell }: { cell: Cell | undefined }) {
  const locale = useLocale();
  if (!cell)
    return (
      <span aria-hidden className="text-ink-muted">
        –
      </span>
    );
  const guests = cell.guestBreakfast + cell.guestDinner;
  // Untouched future days show "–": they count 0 until the meal locks.
  if (cell.open.breakfast && cell.open.dinner && guests === 0)
    return (
      <span aria-hidden className="w-full text-center text-ink-muted">
        –
      </span>
    );
  const total =
    (cell.open.breakfast ? 0 : cell.breakfast) +
    (cell.open.dinner ? 0 : cell.dinner) +
    guests;
  return (
    <span
      aria-hidden
      className={cn(
        "w-full text-center font-heading text-[16px] font-semibold tabular-nums",
        total === 0 && "font-normal text-ink-muted",
      )}
    >
      {formatCount(total, locale)}
    </span>
  );
}

function Marks({ cell }: { cell?: Cell }) {
  const t = useTranslations("mealsPage");
  const locale = useLocale();
  if (!cell)
    return (
      <span aria-hidden className="text-ink-muted">
        –
      </span>
    );
  const guests = cell.guestBreakfast + cell.guestDinner;
  // value 1 = full, 0.5 = half (shown "½"), 0 = off (struck through).
  const mark = (value: number, label: string, tone: string, open = false) => (
    <span
      className={cn(
        "flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-[12px] font-semibold",
        open
          ? "border border-dashed border-line text-ink-muted"
          : value
            ? tone
            : "border border-line text-ink-muted line-through",
      )}
    >
      {label}
      {value === 0.5 && "½"}
    </span>
  );
  return (
    <span aria-hidden className="flex items-center gap-1">
      {mark(
        cell.breakfast,
        t("breakfastShort"),
        "bg-turmeric text-on-turmeric",
        cell.open.breakfast,
      )}
      {mark(
        cell.dinner,
        t("dinnerShort"),
        "bg-night text-on-night",
        cell.open.dinner,
      )}
      {guests > 0 && (
        <span className="text-[12px] font-semibold">
          +{formatCount(guests, locale)}
        </span>
      )}
    </span>
  );
}

type ViewProps = SheetProps & {
  canEdit: (memberId: string, date: string) => boolean;
  onSelect: (s: { memberId: string; date: string }) => void;
};

function cellLabel(
  t: ReturnType<typeof useTranslations>,
  name: string,
  date: string,
  cell: Cell | undefined,
  locale: string,
) {
  if (!cell) return `${name}, ${formatDate(date, locale)}: ${t("notInMess")}`;
  return t("cellLabel", {
    name,
    date: formatDate(date, locale),
    breakfast: t(cell.breakfast === 1 ? "on" : cell.breakfast ? "half" : "off"),
    dinner: t(cell.dinner === 1 ? "on" : cell.dinner ? "half" : "off"),
    guests: formatCount(cell.guestBreakfast + cell.guestDinner, locale),
  });
}

// memo: opening a cell must not redraw the other 200.
const Grid = memo(function Grid({
  days,
  members,
  grid,
  dayTotals,
  totals,
  today,
  canEdit,
  onSelect,
  mode,
}: ViewProps & { mode: "totals" | "sheet" }) {
  const t = useTranslations("mealsPage");
  const locale = useLocale();
  const dayFormat = new Intl.DateTimeFormat(
    locale === "bn" ? "bn-BD" : "en-GB",
    { day: "numeric", weekday: "short", timeZone: "UTC" },
  );
  const dayName = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

  // Open with today's row in view instead of the 1st of the month.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroller.current;
    const row = box?.querySelector<HTMLElement>("[data-today]");
    if (box && row) box.scrollTop = row.offsetTop - box.clientHeight / 2;
  }, []);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={t("viewSheet")}
      tabIndex={0}
      // relative: the cells' screen-reader labels stay inside this scroll box instead of widening the page
      className="relative max-h-[70vh] overflow-auto rounded-block border border-line bg-surface"
    >
      <table className="w-max min-w-full border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky top-0 left-0 z-20 border-b border-line bg-surface px-3 py-2 text-left font-medium"
            >
              {t("date")}
            </th>
            {members.map((m) => (
              <th
                key={m.id}
                scope="col"
                className="sticky top-0 z-10 max-w-28 border-b border-line bg-surface px-2 py-2 text-left font-medium"
              >
                <span className="line-clamp-2">{m.name}</span>
              </th>
            ))}
            <th
              scope="col"
              className="sticky top-0 z-10 border-b border-line bg-surface px-3 py-2 text-right font-medium"
            >
              {t("total")}
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr
              key={day}
              data-today={day === today || undefined}
              aria-current={day === today ? "date" : undefined}
              className={cn(
                day > today && "bg-paper text-ink-muted",
                day === today && "bg-turmeric/10",
              )}
            >
              <th
                scope="row"
                className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-1 text-left font-normal whitespace-nowrap tabular-nums"
              >
                {dayName(day)}
              </th>
              {members.map((m) => {
                const cell = grid[m.id]?.[day];
                const editable = canEdit(m.id, day);
                const label = cellLabel(t, m.name, day, cell, locale);
                return (
                  <td key={m.id} className="border-b border-line px-1 py-1">
                    {editable ? (
                      <button
                        type="button"
                        onClick={() => onSelect({ memberId: m.id, date: day })}
                        className="flex min-h-11 min-w-16 items-center rounded-lg px-1.5 transition-colors hover:bg-accent"
                      >
                        <span className="sr-only">{label}</span>
                        {mode === "totals" ? (
                          <DayTotal cell={cell} />
                        ) : (
                          <Marks cell={cell} />
                        )}
                      </button>
                    ) : (
                      <span
                        role="img"
                        aria-label={label}
                        className="flex min-h-11 min-w-16 items-center px-1.5"
                      >
                        {mode === "totals" ? (
                          <DayTotal cell={cell} />
                        ) : (
                          <Marks cell={cell} />
                        )}
                      </span>
                    )}
                  </td>
                );
              })}
              <td className="border-b border-line px-3 text-right font-semibold tabular-nums">
                {formatCount(dayTotals[day].total, locale)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th
              scope="row"
              className="sticky bottom-0 left-0 z-20 bg-surface px-3 py-3 text-left font-semibold"
            >
              {t("total")}
            </th>
            {members.map((m) => (
              <td
                key={m.id}
                className="sticky bottom-0 z-10 bg-surface px-2.5 py-3 font-heading text-[16px] font-semibold tabular-nums"
              >
                {formatCount(m.meals.total, locale)}
              </td>
            ))}
            <td className="sticky bottom-0 z-10 bg-surface px-3 py-3 text-right font-heading text-[16px] font-bold tabular-nums">
              {formatCount(totals.total, locale)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
});

function PersonView({
  days,
  members,
  grid,
  today,
  myMemberId,
  canEdit,
  onSelect,
}: ViewProps) {
  const t = useTranslations("mealsPage");
  const locale = useLocale();
  const [personId, setPersonId] = useState(
    members.some((m) => m.id === myMemberId) ? myMemberId : members[0]?.id,
  );
  const person = members.find((m) => m.id === personId);
  if (!person) return null;

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-sm font-medium">
        {t("person")}
        <select
          value={personId}
          onChange={(e) => setPersonId(e.target.value)}
          className="h-12 max-w-sm rounded-[14px] border border-line bg-surface px-3 text-[16px]"
        >
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <ul className="divide-y divide-line border-y border-line">
        {days.map((day) => {
          const cell = grid[person.id]?.[day];
          const editable = canEdit(person.id, day);
          const content = (
            <>
              <span className="w-28 text-[15px] tabular-nums">
                {formatDate(day, locale)}
              </span>
              <Marks cell={cell} />
            </>
          );
          return (
            <li
              key={day}
              className={cn(day > today && "bg-paper text-ink-muted")}
            >
              {editable ? (
                <button
                  type="button"
                  onClick={() => onSelect({ memberId: person.id, date: day })}
                  className="flex min-h-12 w-full items-center gap-4 text-left transition-colors hover:bg-accent"
                >
                  <span className="sr-only">
                    {cellLabel(t, person.name, day, cell, locale)}
                  </span>
                  {content}
                </button>
              ) : (
                <span className="flex min-h-12 items-center gap-4">
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="flex items-baseline justify-between text-[16px] font-semibold">
        {t("total")}
        <span className="font-heading text-[22px] tabular-nums">
          {formatCount(person.meals.total, locale)}
        </span>
      </p>
    </div>
  );
}

function CellEditor({
  selected,
  onClose,
  members,
  grid,
  isManager,
  cutoffs,
  onEdit,
}: SheetProps & {
  selected: { memberId: string; date: string } | null;
  onClose: () => void;
  onEdit: (
    memberId: string,
    date: string,
    meal: "breakfast" | "dinner",
    choice: { value: number; guests: number } | null,
  ) => void;
}) {
  const locale = useLocale();
  const cell = selected ? grid[selected.memberId]?.[selected.date] : undefined;
  const name = members.find((m) => m.id === selected?.memberId)?.name ?? "";
  const now = new Date();

  return (
    <Drawer
      open={Boolean(selected && cell)}
      onOpenChange={(open) => !open && onClose()}
    >
      <DrawerContent className="mx-auto w-full max-w-lg data-[swipe-direction=down]:rounded-t-sheet">
        {selected && cell && (
          <>
            <DrawerHeader className="px-5 pt-5">
              <DrawerTitle className="font-heading text-[20px] font-semibold">
                {name}, {formatDate(selected.date, locale)}
              </DrawerTitle>
            </DrawerHeader>
            <div className="grid grid-cols-2 gap-3 px-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
              {(["breakfast", "dinner"] as const).map((meal) => (
                <MealTile
                  // Not keyed on the values: a refresh mid-edit must not reset taps that are still being saved.
                  key={`${meal}-${selected.memberId}-${selected.date}`}
                  meal={meal}
                  dayLabel={formatDate(selected.date, locale)}
                  value={Number(cell[meal])}
                  guests={
                    meal === "breakfast"
                      ? cell.guestBreakfast
                      : cell.guestDinner
                  }
                  lockTime={formatTime(cutoffs[meal].slice(0, 5), locale)}
                  locked={
                    !isManager && isLocked(selected.date, meal, cutoffs, now)
                  }
                  target={selected}
                  onChange={(choice) =>
                    onEdit(selected.memberId, selected.date, meal, choice)
                  }
                />
              ))}
            </div>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
}
