"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { setMessDisabled } from "@/actions/account";
import { Button } from "@/components/ui/button";
import { attempt } from "@/lib/errors";

export function DisableButton({
  messId,
  disabled,
}: {
  messId: string;
  disabled: boolean;
}) {
  const t = useTranslations("admin");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  return (
    <Button
      variant={disabled ? "outline" : "destructive"}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await attempt(() =>
            setMessDisabled(messId, !disabled),
          );
          if (result.ok) toast.success(t("saved"));
          else toast.error(te(result.error));
        })
      }
    >
      {t(disabled ? "enable" : "disable")}
    </Button>
  );
}
