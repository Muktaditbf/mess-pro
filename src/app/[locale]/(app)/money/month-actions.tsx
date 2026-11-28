"use client";

import { Lock, LockOpen } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { closeMonth, reopenMonth } from "@/actions/months";
import { FieldError } from "@/components/action-feedback";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMonth } from "@/lib/format";
import { attempt } from "@/lib/errors";

/** Managers: close a finished month, or reopen a closed one with a reason. Both ask first. */
export function MonthActions({
  monthId,
  year,
  month,
  status,
  ended,
  waiting,
}: {
  monthId: string;
  year: number;
  month: number;
  status: "open" | "closed";
  ended: boolean;
  /** Entries still waiting for approval: a finished month closes by itself once there are none. */
  waiting: number;
}) {
  const t = useTranslations("monthActions");
  const te = useTranslations("errors");
  const locale = useLocale();
  const name = formatMonth(year, month, locale);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (status === "open" && !ended) return null;

  const confirm = () =>
    start(async () => {
      const result =
        status === "open"
          ? await attempt(() => closeMonth(monthId))
          : await attempt(() => reopenMonth(monthId, reason));
      if (result.ok) {
        toast.success(
          t(status === "open" ? "closed" : "reopened", { month: name }),
        );
        setOpen(false);
      } else setError(te(result.error));
    });

  return (
    <section
      aria-label={t(status === "open" ? "close" : "reopen", { month: name })}
    >
      {status === "open" && (
        <p className="mb-3 max-w-prose text-[15px] text-ink-muted">
          {waiting > 0
            ? t("waitingToClose", { month: name, count: waiting })
            : t("closesItself", { month: name })}
        </p>
      )}
      {status === "closed" && (
        <p className="mb-3 flex items-center gap-2 text-[15px] text-ink-muted">
          <Lock className="size-4" aria-hidden />
          {t("closedState", { month: name })}
        </p>
      )}
      <Button
        variant={status === "open" ? "default" : "outline"}
        onClick={() => setOpen(true)}
      >
        {status === "open" ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
        {t(status === "open" ? "close" : "reopen", { month: name })}
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title={t(status === "open" ? "closeTitle" : "reopenTitle", {
          month: name,
        })}
      >
        <div className="flex flex-col gap-4">
          <p className="text-[16px]">
            {t(status === "open" ? "closeBody" : "reopenBody", { month: name })}
          </p>
          {status === "closed" && (
            <div>
              <Label htmlFor="reopen-reason">{t("reason")}</Label>
              <Input
                id="reopen-reason"
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
                className="mt-2"
              />
            </div>
          )}
          <FieldError id="month-error" message={error} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={confirm} disabled={pending}>
              {t(status === "open" ? "confirmClose" : "confirmReopen")}
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </section>
  );
}
