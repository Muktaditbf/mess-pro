"use client";

import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FieldError } from "@/components/action-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { requestJoin } from "../welcome/actions";

export function JoinForm({
  defaultCode,
  defaultName,
}: {
  defaultCode: string;
  defaultName: string;
}) {
  const t = useTranslations("join");
  const te = useTranslations("errors");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(requestJoin, null);

  if (state?.ok) {
    return (
      <div className="mt-8">
        <p role="status" className="flex gap-3 text-[17px]">
          <CircleCheck
            className="mt-0.5 size-6 shrink-0 text-leaf"
            aria-hidden
          />
          {t("sent", { mess: state.messName ?? "" })}
        </p>
        <Link
          href="/welcome"
          className="mt-6 inline-flex h-12 items-center text-[16px] font-medium underline-offset-4 hover:underline"
        >
          {tc("back")}
        </Link>
      </div>
    );
  }

  const error = state && !state.ok ? te(state.error) : undefined;
  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <div>
        <Label htmlFor="code">{t("code")}</Label>
        <Input
          id="code"
          name="code"
          required
          maxLength={6}
          defaultValue={defaultCode}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "join-error" : undefined}
          className="mt-2 font-heading text-[22px] tracking-[0.3em] uppercase"
        />
      </div>
      <div>
        <Label htmlFor="displayName">{t("displayName")}</Label>
        <Input
          id="displayName"
          name="displayName"
          required
          maxLength={60}
          defaultValue={defaultName}
          className="mt-2"
        />
      </div>
      <FieldError id="join-error" message={error} />
      <Button type="submit" disabled={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}
