import "server-only";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { dhakaToday } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user and their current mess membership, read once per request.
 * Reads cookies, so call it only inside a <Suspense> boundary, a Server Action or a Route Handler.
 */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: member } = await supabase
    .from("mess_members")
    .select("id, mess_id, display_name, role, messes(name, invite_code)")
    .eq("user_id", userId)
    .or(`left_on.is.null,left_on.gte.${dhakaToday()}`)
    // Someone who left today and already joined another mess: the new mess wins.
    .order("left_on", { ascending: false, nullsFirst: true })
    .limit(1)
    .maybeSingle()
    // A failed read must show the error page, never "you have no mess" (which offers to create one).
    .throwOnError();

  return {
    supabase,
    userId,
    email: (data?.claims?.email as string | undefined) ?? null,
    member: member
      ? {
          id: member.id,
          messId: member.mess_id,
          displayName: member.display_name,
          isManager: member.role === "manager",
          messName: member.messes.name,
          inviteCode: member.messes.invite_code,
        }
      : null,
  };
});

/** Joins a mess the user's email was invited to (if any) and records the sign-in in the activity log. */
export async function afterSignIn(
  supabase: Awaited<ReturnType<typeof createClient>>,
) {
  await supabase.rpc("accept_email_invite");
  await supabase.rpc("log_sign_in");
}

export async function requireUser(locale: string) {
  const session = await getSession();
  if (!session) return redirect({ href: "/login", locale });
  return session;
}

export async function requireMember(locale: string) {
  const session = await requireUser(locale);
  if (!session.member) return redirect({ href: "/welcome", locale });
  return { ...session, member: session.member };
}

export async function requireManager(locale: string) {
  const session = await requireMember(locale);
  if (!session.member.isManager) return redirect({ href: "/today", locale });
  return session;
}

export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => [...part][0] ?? "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}
