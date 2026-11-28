// Local demo data: `npm run seed` (after `npx supabase db reset`).
// Creates "Nirala Mess" with a manager, three members and one member without an account (Jalal Mia).
// Sign in as any of them with the email below; the 6-digit code arrives in Mailpit (http://127.0.0.1:54324).
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(
  execSync("npx supabase status -o json", {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString(),
);
if (!String(status.API_URL).includes("127.0.0.1"))
  throw new Error("Seeding is for the local stack only.");

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(status.API_URL, status.SECRET_KEY, options);
const password = "local-demo-only";

async function user(email: string, name: string) {
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (created.error) throw new Error(`${email}: ${created.error.message}`);
  const client = createClient(status.API_URL, status.PUBLISHABLE_KEY, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return client;
}

const manager = await user("rafi@demo.local", "Rafi Ahmed");
const mess = await manager.rpc("create_mess", {
  p_name: "Nirala Mess",
  p_display_name: "Rafi Ahmed",
});
if (mess.error) throw mess.error;
const { data: invite } = await manager
  .from("messes")
  .select("invite_code")
  .eq("id", mess.data)
  .single();

for (const [email, name] of [
  ["rahim@demo.local", "Rahim Uddin"],
  ["karim@demo.local", "Karim Hossain"],
  ["sabbir@demo.local", "Sabbir Rahman"],
]) {
  const member = await user(email, name);
  const joined = await member.rpc("request_join", {
    p_code: invite!.invite_code,
    p_display_name: name,
  });
  if (joined.error) throw joined.error;
}
const { data: requests } = await manager
  .from("join_requests")
  .select("id")
  .eq("status", "pending");
for (const r of requests ?? []) {
  const decided = await manager.rpc("decide_join", {
    p_request_id: r.id,
    p_approve: true,
  });
  if (decided.error) throw decided.error;
}
await manager.from("mess_members").insert({
  mess_id: mess.data,
  display_name: "Jalal Mia",
  joined_on: new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(new Date()),
});

console.log(`Seeded "Nirala Mess" (invite code ${invite!.invite_code}).`);
console.log(
  "Sign in as rafi@demo.local (manager), rahim@ / karim@ / sabbir@demo.local (members).",
);
