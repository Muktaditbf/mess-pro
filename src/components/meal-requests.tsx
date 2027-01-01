"use client";

import { useLocale, useTranslations } from "next-intl";
import { cancelMealRequest, decideMealRequest } from "@/actions/meals";
import { Button } from "@/components/ui/button";
import { useAnswer } from "@/components/use-answer";
import { formatCount, formatShortDate } from "@/lib/format";

type Request = {
  id: string;
  memberId: string;
  kind: "day" | "default";
  date: string | null;
  change: Record<string, number | boolean>;
};

/**
 * Meal changes waiting for approval. Managers (and the owner) approve or reject; a member sees their own and
 * can take one back.
 */
export function MealRequests({
  requests,
  names,
  isManager,
}: {
  requests: Request[];
  names: Record<string, string>;
  isManager: boolean;
}) {
  const t = useTranslations("mealRequests");
  const tm = useTranslations("today.meals");
  const locale = useLocale();
  const { gone, answer } = useAnswer();
  if (requests.length === 0) return null;

  const state = (v: number | boolean) =>
    v === true || v === 1 ? tm("on") : v === 0.5 ? tm("half") : tm("off");
  const describe = (r: Request) => {
    const parts: string[] = [];
    for (const meal of ["breakfast", "dinner"] as const) {
      const key = r.kind === "default" ? `default_${meal}` : meal;
      if (key in r.change) parts.push(`${tm(meal)}: ${state(r.change[key])}`);
      const guests = `guest_${meal}`;
      if (guests in r.change)
        parts.push(
          t("guests", {
            meal: tm(meal),
            count: formatCount(Number(r.change[guests]), locale),
          }),
        );
    }
    return parts.join(", ");
  };

  return (
    <section
      aria-labelledby="meal-requests-heading"
      hidden={requests.every((r) => gone.includes(r.id))}
    >
      <h2
        id="meal-requests-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t(isManager ? "title" : "yours")}
      </h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {requests.map((r) => {
          const what = describe(r);
          const who = names[r.memberId] ?? "";
          const when =
            r.kind === "default"
              ? t("regular")
              : formatShortDate(r.date!, locale);
          return (
            <li
              key={r.id}
              data-gone={gone.includes(r.id) || undefined}
              inert={gone.includes(r.id)}
              className="fold"
            >
              <div>
                <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[16px] font-medium">
                      {isManager ? `${who}, ${when}` : when}
                    </span>
                    <span className="text-[14px] text-ink-muted">{what}</span>
                  </span>
                  <span className="flex gap-2">
                    {isManager ? (
                      <>
                        <Button
                          variant="outline"
                          aria-label={t("rejectFor", { name: who, when })}
                          onClick={() =>
                            answer(
                              r.id,
                              () => decideMealRequest(r.id, false),
                              t("rejected"),
                            )
                          }
                        >
                          {t("reject")}
                        </Button>
                        <Button
                          aria-label={t("approveFor", { name: who, when })}
                          onClick={() =>
                            answer(
                              r.id,
                              () => decideMealRequest(r.id, true),
                              t("approved"),
                            )
                          }
                        >
                          {t("approve")}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        onClick={() =>
                          answer(
                            r.id,
                            () => cancelMealRequest(r.id),
                            t("cancelled"),
                          )
                        }
                      >
                        {t("cancel")}
                      </Button>
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
