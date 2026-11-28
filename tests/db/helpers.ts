import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type Client = SupabaseClient<Database>;

// Reads the running local stack's URL and keys, so tests work locally and in CI without env files.
const status = JSON.parse(
  execSync("npx supabase status -o json", {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString(),
) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin: Client = createClient<Database>(
  status.API_URL,
  status.SECRET_KEY,
  options,
);
export const anon: Client = createClient<Database>(
  status.API_URL,
  status.PUBLISHABLE_KEY,
  options,
);

export function testEmail(name: string) {
  return `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@test.local`;
}

export async function newUser(
  name: string,
  email = testEmail(name),
): Promise<{ id: string; client: Client }> {
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  const client = createClient<Database>(
    status.API_URL,
    status.PUBLISHABLE_KEY,
    options,
  );
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  return { id: data.user.id, client };
}

/** Today in Asia/Dhaka as YYYY-MM-DD. */
export function dhakaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(),
  );
}

export function firstOfNextMonth(): string {
  const [y, m] = dhakaToday().split("-").map(Number);
  return m === 12
    ? `${y + 1}-01-01`
    : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export function previousMonth(): {
  year: number;
  month: number;
  firstDay: string;
} {
  const [y, m] = dhakaToday().split("-").map(Number);
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  return {
    year,
    month,
    firstDay: `${year}-${String(month).padStart(2, "0")}-01`,
  };
}
