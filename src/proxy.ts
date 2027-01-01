import { createServerClient } from "@supabase/ssr";
import createMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { cookieOptions } from "./lib/supabase/cookies";
import { supabasePublishableKey, supabaseUrl } from "./lib/supabase/config";

const handleI18n = createMiddleware(routing);

// Paths (after the locale) that signed-out visitors may open.
// "/view": guest view, anyone with a mess's view code may look without an account.
const PUBLIC_PATHS = new Set(["/", "/login", "/view"]);

/** Supabase's session cookie, whole or in numbered parts. */
const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

export default async function proxy(request: NextRequest) {
  const response = handleI18n(request);
  const location = response.headers.get("location");
  if (location) {
    // e.g. "/" → "/bn". The installed app opens "/": someone signed in goes to Overview in this one step, not via
    // "/bn". Only the cookie's name is looked at here; Overview checks the sign-in itself.
    if (
      request.nextUrl.pathname === "/" &&
      request.cookies.getAll().some((c) => SESSION_COOKIE.test(c.name))
    ) {
      const overview = new URL(location, request.url);
      overview.pathname += "/today";
      response.headers.set("location", overview.href);
    }
    return response;
  }

  // Refresh the Supabase session cookie on every request.
  const supabase = createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) =>
        list.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        ),
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const [, locale, ...rest] = request.nextUrl.pathname.split("/");
  const path = `/${rest.join("/")}`.replace(/\/$/, "") || "/";

  const redirectTo = (target: string) => {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  // Optimistic checks only; every page and action verifies the session again.
  // Guest view: anyone with a mess's view code may look, without an account.
  if (!signedIn && !PUBLIC_PATHS.has(path)) {
    const next = path + request.nextUrl.search;
    return redirectTo(`/${locale}/login?next=${encodeURIComponent(next)}`);
  }
  if (signedIn && (path === "/" || path === "/login")) {
    return redirectTo(`/${locale}/today`);
  }
  return response;
}

export const config = {
  // Everything except API routes, the OAuth callback, Next internals and files with an extension.
  matcher: "/((?!api|auth|_next|_vercel|.*\\..*).*)",
};
