"use server";

import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { refreshPages } from "@/lib/changed";
import { errorKey, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const name = z.string().trim().min(1).max(60);

const createSchema = z.object({
  locale: z.enum(["bn", "en"]),
  name: z.string().trim().min(1).max(80),
  displayName: name,
  address: z.string().trim().max(200).optional(),
});

export async function createMess(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const input = createSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_mess", {
    p_name: input.data.name,
    p_display_name: input.data.displayName,
    p_address: input.data.address || undefined,
  });
  if (error) return { ok: false, error: errorKey(error) };
  refreshPages();
  redirect({ href: "/today", locale: input.data.locale });
  return { ok: true };
}

export type JoinState = ActionResult & { messName?: string };

const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z2-9]{6}$/),
  displayName: name,
});

export async function requestJoin(
  _prev: JoinState | null,
  form: FormData,
): Promise<JoinState> {
  const input = joinSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { ok: false, error: "invalid_code" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_join", {
    p_code: input.data.code,
    p_display_name: input.data.displayName,
  });
  if (error) return { ok: false, error: errorKey(error) };
  if (!data) return { ok: false, error: "invalid_code" };
  return { ok: true, messName: data };
}
