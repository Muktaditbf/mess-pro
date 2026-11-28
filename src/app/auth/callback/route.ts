import { NextResponse, type NextRequest } from "next/server";
import { afterSignIn } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

// Google sign-in and the emailed sign-in link land here with a one-time code (PKCE).
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const locale = url.searchParams.get("locale") === "en" ? "en" : "bn";
  const next = safeNextPath(url.searchParams.get("next"));
  const code = url.searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await afterSignIn(supabase);
      return NextResponse.redirect(new URL(`/${locale}${next}`, url.origin));
    }
  }
  return NextResponse.redirect(
    new URL(
      `/${locale}/login?error=${url.searchParams.get("via") === "email" ? "link" : "google"}`,
      url.origin,
    ),
  );
}
