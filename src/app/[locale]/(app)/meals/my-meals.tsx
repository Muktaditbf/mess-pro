"use client";

import { useTranslations } from "next-intl";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { setAway, setDefaults } from "@/actions/meals";
import { FieldError, useActionToast } from "@/components/action-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { attempt, safe } from "@/lib/errors";

const safeSetAway = safe(setAway);

/** Regular meals (defaults) as two switches. Used for yourself, and by managers for anyone. */
export function RegularMeals({
  memberId,
  breakfast,
  dinner,
  title,
  asked,
}: {
  memberId: string;
  breakfast: boolean;
  dinner: boolean;
  title?: string;
  /** Regular meals this member asked for, waiting for approval. */
  asked?: { breakfast: boolean; dinner: boolean };
}) {
  const t = useTranslations("mealsPage");
  const tm = useTranslations("today.meals");
  const te = useTranslations("errors");
  const [, start] = useTransition();
  const [state, setState] = useOptimistic<
    { breakfast: boolean; dinner: boolean },
    { breakfast: boolean; dinner: boolean }
  >(asked ?? { breakfast, dinner }, (_, next) => next);

  const toggle = (meal: "breakfast" | "dinner") =>
    start(async () => {
      const next = { ...state, [meal]: !state[meal] };
      setState(next);
      const result = await attempt(() =>
        setDefaults(memberId, next.breakfast, next.dinner),
      );
      if (!result.ok) toast.error(te(result.error));
      else toast.success(result.pending ? tm("sent") : t("defaultsSaved"));
    });

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-heading text-[20px] font-semibold">
        {title ?? t("myMeals")}
      </legend>
      <p className="text-[15px] text-ink-muted">{t("myMealsHint")}</p>
      {asked && <p className="text-[14px] font-semibold">{tm("waiting")}</p>}
      <div className="mt-2 flex flex-wrap gap-3">
        {(["breakfast", "dinner"] as const).map((meal) => (
          <button
            key={meal}
            type="button"
            role="switch"
            aria-checked={state[meal]}
            onClick={() => toggle(meal)}
            className="flex min-h-12 items-center gap-3 rounded-[14px] border border-line bg-surface px-4 text-[16px] font-medium transition-colors"
          >
            <span
              aria-hidden
              className="relative h-6 w-10 rounded-full bg-line transition-colors data-[on=true]:bg-night"
              data-on={state[meal]}
            >
              <span
                className="absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow transition-transform data-[on=true]:translate-x-4"
                data-on={state[meal]}
              />
            </span>
            {tm(meal)}
            <span className="text-ink-muted">
              {tm(state[meal] ? "on" : "off")}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function AwayForm({
  memberId,
  today,
}: {
  memberId: string;
  today: string;
}) {
  const t = useTranslations("mealsPage");
  const te = useTranslations("errors");
  const tm = useTranslations("today.meals");
  const [state, action, pending] = useActionState(safeSetAway, null);
  const [from, setFrom] = useState(today);
  useActionToast(
    state,
    state?.ok && state.pending ? tm("sent") : t("awayDone"),
  );

  return (
    <section aria-labelledby="away-heading">
      <h2 id="away-heading" className="font-heading text-[20px] font-semibold">
        {t("away")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("awayHint")}</p>
      <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="memberId" value={memberId} />
        <div>
          <Label htmlFor="away-from">{t("from")}</Label>
          <Input
            id="away-from"
            name="from"
            type="date"
            required
            min={today}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-2 w-44"
          />
        </div>
        <div>
          <Label htmlFor="away-to">{t("to")}</Label>
          <Input
            id="away-to"
            name="to"
            type="date"
            required
            min={from || today}
            className="mt-2 w-44"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {t("awaySave")}
        </Button>
      </form>
      <FieldError
        id="away-error"
        message={state && !state.ok ? te(state.error) : undefined}
      />
    </section>
  );
}
