"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSuperAdmin } from "@/lib/super-admin";
import { leaveMess } from "./months";

/**
 * Delete my account. Same rules as leaving: settled (৳0) and not the last manager.
 * The mess keeps the person's past meals and payments under their name so its numbers still add up;
 * the login, email and profile are removed.
 */
export async function deleteAccount(locale: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return fail("not_signed_in");
  if (session.member) {
    const left = await leaveMess();
    if (!left.ok) return left;
  }
  const admin = createAdminClient();
  const cleared = await admin.rpc("anonymize_user", {
    p_user_id: session.userId,
  });
  if (cleared.error) {
    console.error("Clearing the account's references failed", cleared.error);
    return fail("unexpected");
  }
  const { error } = await admin.auth.admin.deleteUser(session.userId);
  if (error) {
    console.error("Account deletion failed", error);
    return fail("unexpected");
  }
  await session.supabase.auth.signOut();
  redirect(`/${locale === "en" ? "en" : "bn"}`);
}

/** Super admin (SUPER_ADMIN_EMAILS): disable or enable a whole mess. */
export async function setMessDisabled(
  messId: string,
  disabled: boolean,
): Promise<ActionResult> {
  const session = await getSession();
  if (!isSuperAdmin(session?.email)) return fail("not_allowed");
  if (!z.uuid().safeParse(messId).success) return fail("invalid");
  const { error } = await createAdminClient()
    .from("messes")
    .update({ disabled })
    .eq("id", messId);
  if (error) return fail("unexpected");
  refresh();
  return ok();
}
