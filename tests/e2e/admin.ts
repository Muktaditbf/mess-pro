import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

// Service-role client for test setup only (e.g. creating a past month). Local stack only.
const status = JSON.parse(
  execSync("npx supabase status -o json", {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString(),
) as { API_URL: string; SECRET_KEY: string };

export const admin = createClient(status.API_URL, status.SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function messIdByName(name: string): Promise<string> {
  const { data, error } = await admin
    .from("messes")
    .select("id")
    .eq("name", name)
    .single();
  if (error) throw error;
  return data.id;
}

export function previousMonth() {
  const dhaka = new Date(Date.now() + 6 * 3_600_000);
  const y = dhaka.getUTCFullYear();
  const m = dhaka.getUTCMonth() + 1;
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  return { year, month, key: `${year}-${String(month).padStart(2, "0")}` };
}

/**
 * Makes exactly today's meals (and earlier days') count in this person's mess, whatever time the test runs:
 * today's dinner would otherwise count only after its cutoff. Runs as the database's system mode.
 */
export function mealsChosenUpToToday(email: string) {
  if (!/^[\w.+-]+@[\w.-]+$/.test(email)) throw new Error("bad email");
  // Later days are set to no meals: after the breakfast cutoff (10 pm by default) tomorrow's breakfast would
  // otherwise count too, and the test's numbers would depend on the time it runs.
  const mess = `(select mm.mess_id from public.mess_members mm join auth.users u on u.id = mm.user_id
      where u.email = '${email}' limit 1)`;
  const sql = `begin; set local mess.system = 'on';
    update public.meals set breakfast_set = true, dinner_set = true
    where date <= public.dhaka_today() and mess_id = ${mess};
    update public.meals set breakfast = 0, dinner = 0, breakfast_set = true, dinner_set = true
    where date > public.dhaka_today() and mess_id = ${mess};
    commit;`;
  execSync(
    `docker exec -i supabase_db_mess-pro psql -U postgres -v ON_ERROR_STOP=1 -q`,
    {
      input: sql,
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
}
