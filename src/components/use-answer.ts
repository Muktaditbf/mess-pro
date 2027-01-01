"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { attempt, type ActionResult } from "@/lib/errors";

/**
 * A row answered with one tap is gone at once (give it the "fold" class and data-gone) while the answer is saved.
 * A refused answer brings the row back and says why.
 */
export function useAnswer() {
  const te = useTranslations("errors");
  const [gone, setGone] = useState<string[]>([]);
  const [, start] = useTransition();
  const answer = (
    id: string,
    call: () => Promise<ActionResult>,
    done: string,
  ) => {
    setGone((g) => [...g, id]);
    start(async () => {
      const result = await attempt(call);
      if (result.ok) toast.success(done);
      else {
        setGone((g) => g.filter((x) => x !== id));
        toast.error(te(result.error));
      }
    });
  };
  return { gone, answer };
}
