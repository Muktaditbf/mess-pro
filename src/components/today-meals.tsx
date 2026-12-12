"use client";

import {
  CalendarDays,
  Lock,
  Minus,
  Moon,
  Plus,
  Sunrise,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { useMealSave, type MealChoice } from "@/components/use-meal-save";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  mealUpdateText,
  whatsappShareLink,
  type MealUpdate,
} from "@/lib/whatsapp";

type Meal = "breakfast" | "dinner";
export type MealState = {
  value: number; // 0, 0.5, 1
  guests: number;
  /** Nobody chose it yet: it becomes the regular meal at the cutoff. */
  regular: boolean;
  /** Past the cutoff: members can't change it (managers still can). */
  locked: boolean;
  /** A member's change waiting for approval. */
  asked?: { value?: number; guests?: number };
};
export type MealDay = {
  date: string;
  which: "today" | "tomorrow";
  meals: Record<Meal, MealState>;
};

const ICON = { breakfast: Sunrise, dinner: Moon } as const;

/** Today and Tomorrow, breakfast and dinner as cards (the user's design), plus sending the change on WhatsApp. */
export function TodayMeals({
  days,
  memberId,
  memberName,
  isManager,
  lockTimes,
  groupLink,
}: {
  days: MealDay[];
  memberId: string;
  memberName: string;
  isManager: boolean;
  lockTimes: Record<Meal, string>;
  groupLink: string | null;
}) {
  const t = useTranslations("today.meals");
  const tw = useTranslations("whatsapp");
  const locale = useLocale();
  const [sent, setSent] = useState<MealUpdate[]>([]);

  // What each card shows: an open request wins (it's what the member asked for).
  const shown = (s: MealState) => ({
    value: s.asked?.value ?? s.value,
    guests: s.asked?.guests ?? s.guests,
  });

  const words = {
    title: tw("title"),
    date: tw("date"),
    meal: (m: Meal) => t(m),
    state: (v: number) => t(v === 1 ? "on" : v === 0.5 ? "half" : "off"),
    guests: (n: number) => tw("guests", { count: formatCount(n, locale) }),
    day: (iso: string) =>
      new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }).format(new Date(`${iso}T00:00:00Z`)),
  };
  const message = () =>
    mealUpdateText(
      memberName,
      sent.length > 0
        ? sent
        : days.flatMap((d) =>
            (["breakfast", "dinner"] as const).map((m) => ({
              date: d.date,
              meal: m,
              ...shown(d.meals[m]),
            })),
          ),
      words,
    );
  /**
   * WhatsApp opens with the message already typed and the person picks the mess group (it's at the top of their
   * chats). A group's invite link can't carry text, so opening it left the message box empty (2026-12-12).
   * The message is also copied, in case WhatsApp drops it. Starts in the tap itself, so no popup blocker stops it.
   */
  const sendToGroup = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    window.open(whatsappShareLink(text), "_blank", "noopener");
  };
  const share = () => sendToGroup(message());

  const remember = (date: string, meal: Meal, choice: MealChoice) =>
    setSent((prev) => [
      ...prev.filter((u) => !(u.date === date && u.meal === meal)),
      { date, meal, ...choice },
    ]);

  return (
    <section aria-label={t("label")} className="flex flex-col gap-5">
      {days.map((d) => (
        <div key={d.date} className="flex flex-col gap-3">
          <h2 className="flex items-center gap-3 text-[17px] font-semibold">
            <CalendarDays
              className="size-5 text-ink-muted"
              strokeWidth={1.75}
              aria-hidden
            />
            {t(d.which)}
            <span aria-hidden className="h-px flex-1 bg-line" />
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {(["breakfast", "dinner"] as const).map((meal) => (
              <TodayTile
                key={meal}
                meal={meal}
                date={d.date}
                title={t(`${d.which}Card`, { meal: t(meal) })}
                state={d.meals[meal]}
                memberId={memberId}
                isManager={isManager}
                lockTime={lockTimes[meal]}
                onSaved={(choice) => remember(d.date, meal, choice)}
              />
            ))}
          </div>
        </div>
      ))}

      <div className="flex flex-col items-center gap-2">
        <Button
          variant="outline"
          onClick={share}
          className="w-full max-w-md rounded-full"
        >
          <WhatsAppIcon />
          {tw("send")}
        </Button>
        {groupLink && (
          <a
            href={groupLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 text-[14px] font-medium text-ink-muted underline-offset-4 hover:underline"
          >
            <Users className="size-4" aria-hidden />
            {tw("openGroup")}
          </a>
        )}
      </div>
    </section>
  );
}

/**
 * One meal tile. The switch turns the meal on or off at once; the rest of the tile opens half and guests. Both
 * show the change straight away and save it in the background (useMealSave); members' changes go for approval.
 */
function TodayTile({
  meal,
  date,
  title,
  state: s,
  memberId,
  isManager,
  lockTime,
  onSaved,
}: {
  meal: Meal;
  date: string;
  title: string;
  state: MealState;
  memberId: string;
  isManager: boolean;
  lockTime: string;
  onSaved: (choice: MealChoice) => void;
}) {
  const t = useTranslations("today.meals");
  const locale = useLocale();
  const { state: v, update } = useMealSave({
    target: { memberId, date },
    meal,
    value: s.asked?.value ?? s.value,
    guests: s.asked?.guests ?? s.guests,
    onSaved,
  });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(v);
  const Icon = ICON[meal];
  const blocked = s.locked && !isManager;
  const on = v.value > 0;

  return (
    <div
      data-meal={meal}
      className="relative flex min-h-[132px] flex-col rounded-tile border border-line bg-surface shadow-raised"
    >
      <button
        type="button"
        disabled={blocked}
        onClick={() => {
          setDraft(v);
          setOpen(true);
        }}
        className="flex flex-1 flex-col gap-3 rounded-tile p-4 text-left transition-transform duration-150 ease-settle active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-80 motion-reduce:transition-none"
      >
        <span
          className={cn(
            "flex size-10 items-center justify-center rounded-2xl bg-tone-soft",
            meal === "breakfast" ? "text-sun" : "text-moon",
          )}
        >
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[16px] leading-snug font-semibold">
            {title}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-ink-muted">
            <StateWord value={v.value} />
            <span aria-hidden>·</span>
            <span>
              {t("guestCount", { count: formatCount(v.guests, locale) })}
            </span>
          </span>
          {s.asked ? (
            <span className="text-[12px] font-semibold text-ink">
              {t("waiting")}
            </span>
          ) : s.regular && !s.locked ? (
            <span className="text-[12px] text-ink-muted">
              {t("regularNote", { time: lockTime })}
            </span>
          ) : null}
        </span>
      </button>
      {blocked ? (
        <Lock
          className="absolute top-6 right-5 size-5 text-ink-muted"
          aria-hidden
        />
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={title}
          onClick={() => update({ value: on ? 0 : 1 })}
          className="absolute top-3 right-3 flex h-11 w-14 items-center justify-center rounded-full"
        >
          <MealSwitch value={v.value} />
        </button>
      )}

      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => !next && setOpen(false)}
        title={title}
      >
        <div className="flex flex-col gap-5">
          <div
            role="radiogroup"
            aria-label={t(meal)}
            className="grid grid-cols-3 gap-2"
          >
            {(
              [
                [1, "on"],
                [0.5, "half"],
                [0, "off"],
              ] as const
            ).map(([value, key]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={draft.value === value}
                onClick={() => setDraft((d) => ({ ...d, value }))}
                className="h-14 rounded-[14px] border-2 border-line text-[16px] font-semibold transition-colors aria-checked:border-ink aria-checked:bg-night aria-checked:text-on-night"
              >
                {t(key)}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[16px] font-medium">{t("guests")}</span>
            <span className="flex items-center gap-3">
              <button
                type="button"
                aria-label={t("removeGuest", { meal: t(meal) })}
                disabled={draft.guests === 0}
                onClick={() =>
                  setDraft((d) => ({ ...d, guests: Math.max(0, d.guests - 1) }))
                }
                className="flex size-11 items-center justify-center rounded-full bg-accent disabled:opacity-40"
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <span
                aria-live="polite"
                className="w-8 text-center font-heading text-[20px] font-semibold tabular-nums"
              >
                {formatCount(draft.guests, locale)}
              </span>
              <button
                type="button"
                aria-label={t("addGuest", { meal: t(meal) })}
                disabled={draft.guests >= 20}
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    guests: Math.min(20, d.guests + 1),
                  }))
                }
                className="flex size-11 items-center justify-center rounded-full bg-accent disabled:opacity-40"
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </span>
          </div>
          <p className="text-[14px] text-ink-muted">
            {s.locked
              ? t("lockedAt", { time: lockTime })
              : t("locksAt", { time: lockTime })}
            {!isManager && ` ${t("needsApproval")}`}
          </p>
          <Button
            onClick={() => {
              update(draft, true);
              setOpen(false);
            }}
            disabled={draft.value === v.value && draft.guests === v.guests}
          >
            {isManager ? t("save") : t("sendForApproval")}
          </Button>
        </div>
      </ResponsiveSheet>
    </div>
  );
}

/** An iPhone-style switch showing the meal's state (the tile itself is the button). Half is half-filled. */
function MealSwitch({ value }: { value: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors",
        value === 1 && "bg-tone",
        value === 0.5 &&
          "bg-[linear-gradient(90deg,var(--tone)_50%,var(--line)_50%)]",
        value === 0 && "bg-ink/20",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[22px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.28)] transition-[left]",
          value === 0
            ? "left-[2px]"
            : value === 1
              ? "left-[20px]"
              : "left-[11px]",
        )}
      />
    </span>
  );
}

function StateWord({ value }: { value: number }) {
  const t = useTranslations("today.meals");
  return (
    <span className="font-semibold text-ink">
      {t(value === 1 ? "on" : value === 0.5 ? "half" : "off")}
    </span>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-current">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.07.89.9-3-.2-.31a8.2 8.2 0 1 1 6.85 3.75Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.78 2.78 0 0 0-.87 2.07 4.83 4.83 0 0 0 1.01 2.56 11.04 11.04 0 0 0 4.23 3.74c1.57.68 2.19.74 2.98.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}
