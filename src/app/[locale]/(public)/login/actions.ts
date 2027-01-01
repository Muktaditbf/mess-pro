"use server";

import { headers } from "next/headers";
import { redirect as externalRedirect } from "next/navigation";
import { z } from "zod";
import { ok, type ActionResult } from "@/lib/errors";
import { redirect } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/safe-next";
import { afterSignIn } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type LoginState =
  | { step: "email"; error?: string }
  | { step: "code"; email: string; error?: string };

const emailSchema = z.email().max(254);
const codeSchema = z.string().regex(/^\d{6}$/);

export async function sendCode(
  _prev: LoginState,
  form: FormData,
): Promise<LoginState> {
  const email = emailSchema.safeParse(
    String(form.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  if (!email.success) return { step: "email", error: "invalidEmail" };

  const locale = form.get("locale") === "en" ? "en" : "bn";
  const next = safeNextPath(String(form.get("next") ?? ""));
  const origin = await siteOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: {
      shouldCreateUser: true,
      // The email has the code and a link; the link signs in on the same browser.
      emailRedirectTo: `${origin}/auth/callback?via=email&locale=${locale}&next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    if (error.status === 429) return { step: "email", error: "tooMany" };
    // Saved for the owner too (lib/error-log.ts): nobody can sign in while this fails.
    console.error("Sign-in email could not be sent", error);
    return { step: "email", error: "sendFailed" };
  }
  return { step: "code", email: email.data };
}

export async function verifyCode(
  _prev: LoginState,
  form: FormData,
): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const locale = form.get("locale") === "en" ? "en" : "bn";
  const code = codeSchema.safeParse(
    String(form.get("code") ?? "").replace(/\s/g, ""),
  );
  if (!code.success) return { step: "code", email, error: "invalidCode" };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: code.data,
    type: "email",
  });
  if (error) return { step: "code", email, error: "wrongCode" };
  await afterSignIn(supabase);

  redirect({ href: safeNextPath(String(form.get("next") ?? "")), locale });
  return { step: "code", email };
}

export async function signInWithGoogle(form: FormData) {
  const locale = form.get("locale") === "en" ? "en" : "bn";
  const next = safeNextPath(String(form.get("next") ?? ""));
  const origin = await siteOrigin();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?locale=${locale}&next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data.url) {
    redirect({ href: "/login?error=google", locale });
    return;
  }
  externalRedirect(data.url); // Google's URL, so not the locale-aware redirect
}

/** The caller then loads the front page afresh (startAfresh): pages of this person stay in the tab until it does. */
export async function signOut(): Promise<ActionResult> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return ok();
}

/**
 * Where sign-in links point back to. Production sets SITE_URL, so a forged Origin header can't change it;
 * local runs and preview deploys fall back to the request's own origin (Supabase's redirect allow-list still applies).
 */
async function siteOrigin() {
  const fixed = process.env.SITE_URL?.replace(/\/$/, "");
  if (fixed) return fixed;
  const h = await headers();
  return h.get("origin") ?? `https://${h.get("host") ?? "localhost"}`;
}
