"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FieldError } from "@/components/action-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createMess } from "../actions";

export function CreateMessForm({ defaultName }: { defaultName: string }) {
  const t = useTranslations("createMess");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [state, action, pending] = useActionState(createMess, null);
  const error = state && !state.ok ? te(state.error) : undefined;

  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <div>
        <Label htmlFor="name">{t("name")}</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          placeholder={t("namePlaceholder")}
          className="mt-2"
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
          autoComplete="name"
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="address">
          {t("address")}{" "}
          <span className="font-normal text-ink-muted">({tc("optional")})</span>
        </Label>
        <Input
          id="address"
          name="address"
          maxLength={200}
          autoComplete="street-address"
          className="mt-2"
        />
      </div>
      <FieldError id="create-error" message={error} />
      <Button type="submit" disabled={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}
