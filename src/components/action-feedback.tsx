"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/errors";

/** Shows a toast whenever a server action returns: the success text, or the translated error. */
export function useActionToast(state: ActionResult | null, success: string) {
  const t = useTranslations("errors");
  const last = useRef(state);
  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) toast.success(success);
    else toast.error(t(state.error));
  }, [state, success, t]);
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-[14px] text-chili">
      {message}
    </p>
  );
}
