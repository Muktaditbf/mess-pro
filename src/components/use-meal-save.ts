"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { setMealDay } from "@/actions/meals";
import { attempt } from "@/lib/errors";

/** value: 0 = off, 0.5 = half portion, 1 = full meal. */
export type MealChoice = { value: number; guests: number };

// Short enough to feel instant, long enough that rapid on/off taps become one request (they flooded the
// server and the Google Sheet sync, 2026-11-26).
const SAVE_DELAY_MS = 300;

/**
 * One meal of one day: shows a tap at once and saves it in the background, one request at a time, the last
 * choice winning. A refused save puts the meal back and says why. Without a target nothing is saved (demo).
 * `onChange` hears every shown change (null = back to what the server has), for screens that total meals.
 */
export function useMealSave({
  target,
  meal,
  value,
  guests,
  onChange,
  onSaved,
}: {
  target?: { memberId: string; date: string };
  meal: "breakfast" | "dinner";
  value: number;
  guests: number;
  onChange?: (choice: MealChoice | null) => void;
  onSaved?: (choice: MealChoice) => void;
}) {
  const t = useTranslations("today.meals");
  const te = useTranslations("errors");
  const [state, setState] = useState<MealChoice>({ value, guests });
  const [dirty, setDirty] = useState(false); // a tap not yet confirmed by the server
  // New server values (another manager, an approval) replace what's shown, unless a tap is still being saved.
  const [server, setServer] = useState({ value, guests });
  if (server.value !== value || server.guests !== guests) {
    setServer({ value, guests });
    if (!dirty) setState({ value, guests });
  }

  const latest = useRef(state); // what the person chose last
  const saved = useRef(state); // what the server has
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  // Nothing waiting: what's shown is what the server has.
  useEffect(() => {
    if (dirty) return;
    latest.current = state;
    saved.current = state;
  }, [state, dirty]);
  const callbacks = useRef({ onChange, onSaved });
  useEffect(() => {
    callbacks.current = { onChange, onSaved };
  });

  const flush = async (): Promise<void> => {
    timer.current = null;
    if (!target || busy.current) return;
    const next = latest.current;
    if (
      next.value === saved.current.value &&
      next.guests === saved.current.guests
    ) {
      setDirty(false);
      return;
    }
    busy.current = true;
    const result = await attempt(() =>
      setMealDay(target.memberId, target.date, meal, next.value, next.guests),
    );
    busy.current = false;
    if (!result.ok) {
      toast.error(te(result.error));
      latest.current = saved.current;
      setState(saved.current);
      setDirty(false);
      callbacks.current.onChange?.(null);
      return;
    }
    saved.current = next;
    callbacks.current.onSaved?.(next);
    if (result.pending) toast.success(t("sent"));
    if (latest.current !== next)
      await flush(); // tapped again while saving
    else setDirty(false);
  };
  const flushOnClose = useRef(flush);
  useEffect(() => {
    flushOnClose.current = flush;
  });
  // Leaving the screen right after a tap still saves it.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void flushOnClose.current();
      }
    },
    [],
  );

  /** `now`: an explicit Save sends at once; taps wait a moment so quick on/off taps become one request. */
  const update = (patch: Partial<MealChoice>, now = false) => {
    navigator.vibrate?.(10);
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setState(next);
    if (!target) return; // landing-page demo
    setDirty(true);
    callbacks.current.onChange?.(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), now ? 0 : SAVE_DELAY_MS);
  };

  return { state, update };
}
