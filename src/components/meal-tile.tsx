"use client";

import {
  CircleCheck,
  CircleOff,
  Clock,
  Lock,
  Minus,
  Moon,
  Plus,
  Sunrise,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { setMealDay } from "@/actions/meals";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { attempt } from "@/lib/errors";

/** value: 0 = off, 0.5 = half portion, 1 = full meal. */
type State = { value: number; guests: number };

type Props = {
  meal: "breakfast" | "dinner";
  /** Already translated: "Today", "Tomorrow" or a date. */
  dayLabel: string;
  value: number;
  guests: number;
  /** Already formatted lock time, e.g. "10:00 pm". */
  lockTime: string;
  locked?: boolean;
  /** Which row to change. Without it the tile is a local demo (landing page). */
  target?: { memberId: string; date: string };
  /** A change this member asked for that waits for approval; the tile shows it with a note. */
  asked?: { value?: number; guests?: number };
};

export function MealTile({
  meal,
  dayLabel,
  value,
  guests,
  lockTime,
  locked = false,
  target,
  asked,
}: Props) {
  const t = useTranslations("today.meals");
  const te = useTranslations("errors");
  const locale = useLocale();
  const waiting =
    asked && (asked.value !== undefined || asked.guests !== undefined);
  const [state, setState] = useState<State>({
    value: asked?.value ?? value,
    guests: asked?.guests ?? guests,
  });
  // Taps change the tile at once but are saved together: one request ~0.8 s after the last tap, never two at
  // the same time (rapid on/off taps flooded the server and the Google Sheet sync, 2026-11-26).
  const latest = useRef(state); // what the person chose last
  const saved = useRef(state); // what the server has
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const flush = async (): Promise<void> => {
    timer.current = null;
    if (!target || busy.current) return;
    const next = latest.current;
    if (
      next.value === saved.current.value &&
      next.guests === saved.current.guests
    )
      return;
    busy.current = true;
    const result = await attempt(() =>
      setMealDay(target.memberId, target.date, meal, next.value, next.guests),
    );
    busy.current = false;
    if (!result.ok) {
      toast.error(te(result.error));
      latest.current = saved.current;
      setState(saved.current);
      return;
    }
    saved.current = next;
    if (result.pending) toast.success(t("sent"));
    if (latest.current !== next) await flush(); // tapped again while saving
  };
  const flushOnClose = useRef(flush);
  useEffect(() => {
    flushOnClose.current = flush;
  });
  // Closing the sheet right after a tap still saves it.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void flushOnClose.current();
      }
    },
    [],
  );
  const on = state.value > 0;

  const mealName = t(meal);
  const MealIcon = meal === "breakfast" ? Sunrise : Moon;
  const StateIcon = on ? CircleCheck : CircleOff;

  const update = (patch: Partial<State>) => {
    if (locked) return;
    navigator.vibrate?.(10);
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setState(next);
    if (!target) return; // landing-page demo
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };

  return (
    <div
      data-meal={meal}
      data-on={on || undefined}
      className={cn(
        "flex flex-col rounded-tile border-2 transition-colors duration-200 ease-settle motion-reduce:transition-none",
        "border-line bg-surface text-ink",
        "data-on:data-[meal=breakfast]:border-turmeric data-on:data-[meal=breakfast]:bg-turmeric data-on:data-[meal=breakfast]:text-on-turmeric",
        "data-on:data-[meal=dinner]:border-night data-on:data-[meal=dinner]:bg-night data-on:data-[meal=dinner]:text-on-night",
        "dark:data-on:data-[meal=dinner]:border-[color-mix(in_oklch,var(--night),white_18%)]",
      )}
    >
      <button
        type="button"
        aria-pressed={on}
        disabled={locked}
        onClick={() => update({ value: on ? 0 : 1 })}
        className="flex flex-col items-start gap-1 rounded-t-[26px] px-4 pt-4 pb-2 text-left transition-transform duration-[120ms] ease-settle active:scale-[0.97] disabled:cursor-not-allowed motion-reduce:transition-none"
      >
        <span className="flex items-center gap-2 text-[16px] font-semibold">
          <MealIcon className="size-5" strokeWidth={1.75} aria-hidden />
          {mealName}
        </span>
        <span className="text-[13px] font-medium">{dayLabel}</span>
        <span className="mt-3 flex items-center gap-2 font-heading text-[28px] leading-none font-bold">
          <StateIcon className="size-6" strokeWidth={2} aria-hidden />
          {t(on ? "on" : "off")}
        </span>
      </button>

      <div className="mt-auto px-4 pb-4">
        <button
          type="button"
          aria-pressed={state.value === 0.5}
          disabled={locked || !on}
          onClick={() => update({ value: state.value === 0.5 ? 1 : 0.5 })}
          className="mb-2 h-9 rounded-full border border-current/30 px-3 text-[13px] font-semibold transition-colors disabled:opacity-40 aria-pressed:bg-current/15"
        >
          {state.value === 0.5 ? `½ ${t("halfOn")}` : t("half")}
        </button>
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            aria-label={t("removeGuest", { meal: mealName })}
            disabled={locked || state.guests === 0}
            onClick={() => update({ guests: Math.max(0, state.guests - 1) })}
            className="flex size-11 items-center justify-center rounded-full bg-current/10 transition-colors hover:bg-current/15 disabled:opacity-40"
          >
            <Minus className="size-4" strokeWidth={2} aria-hidden />
          </button>
          <span
            className="flex flex-col items-center leading-tight"
            aria-live="polite"
          >
            <span className="font-heading text-[18px] font-semibold tabular-nums">
              {formatCount(state.guests, locale)}
            </span>
            <span className="text-[12px] font-medium">{t("guests")}</span>
          </span>
          <button
            type="button"
            aria-label={t("addGuest", { meal: mealName })}
            disabled={locked || state.guests >= 20}
            onClick={() => update({ guests: state.guests + 1 })}
            className="flex size-11 items-center justify-center rounded-full bg-current/10 transition-colors hover:bg-current/15 disabled:opacity-40"
          >
            <Plus className="size-4" strokeWidth={2} aria-hidden />
          </button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[13px] font-medium">
          {locked ? (
            <Lock className="size-3.5" aria-hidden />
          ) : (
            <Clock className="size-3.5" aria-hidden />
          )}
          {t(locked ? "lockedAt" : "locksAt", { time: lockTime })}
        </p>
        {waiting && (
          <p className="mt-1 text-[13px] font-semibold">{t("waiting")}</p>
        )}
      </div>
    </div>
  );
}
