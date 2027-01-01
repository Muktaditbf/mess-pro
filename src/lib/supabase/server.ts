import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { cookieOptions } from "./cookies";
import type { Database } from "./database.types";
import { supabaseUrl, supabasePublishableKey } from "./config";

/** Supabase client acting as the signed-in user (RLS applies). */
export async function createClient() {
  // Signed-in data is per request; say so before Supabase reads the session (it checks the clock).
  // (io, not connection: pages marked "use cache: private" may not ask for a connection.)
  await io();
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    cookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
