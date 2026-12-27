"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import { attempt, type ActionResult } from "@/lib/errors";

/** Says what happened, with an "Undo" button for 8 seconds. */
export function useUndoToast() {
  const t = useTranslations("forms");
  const te = useTranslations("errors");
  return useCallback(
    (message: string, undo: () => Promise<ActionResult>, after?: () => void) =>
      toast.success(message, {
        duration: 8000,
        action: {
          label: t("undo"),
          onClick: async () => {
            const result = await attempt(undo);
            if (result.ok) {
              after?.();
              toast.success(t("undone"));
            } else toast.error(te(result.error));
          },
        },
      }),
    [t, te],
  );
}
