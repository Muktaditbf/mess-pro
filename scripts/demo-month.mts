// Local demo data for screenshots: `npm run seed && npm run demo:month`.
// Fills this month of "Nirala Mess" (from scripts/seed.mts) with made-up meals, bazar, deposits and bills,
// through the same import the app uses for spreadsheets. Every name and number here is invented.
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(
  execSync("npx supabase status -o json", {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString(),
);
if (!String(status.API_URL).includes("127.0.0.1"))
  throw new Error("Demo data is for the local stack only.");
const admin = createClient(status.API_URL, status.SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
}).format(new Date());
const [year, month, todayDay] = today.split("-").map(Number);
const ym = today.slice(0, 7);
const day = (d: number) => `${ym}-${String(d).padStart(2, "0")}`;

const { data: mess } = await admin
  .from("messes")
  .select("id, created_by")
  .eq("name", "Nirala Mess")
  .single()
  .throwOnError();
const { data: monthRow } = await admin
  .from("months")
  .select("id")
  .eq("mess_id", mess!.id)
  .eq("year", year)
  .eq("month", month)
  .single()
  .throwOnError();
const { data: members } = await admin
  .from("mess_members")
  .select("id, display_name")
  .eq("mess_id", mess!.id)
  .order("joined_on")
  .throwOnError();
const ids = members!.map((m) => m.id);
const byName = (start: string) =>
  members!.find((m) => m.display_name.startsWith(start))!.id;

// A steady little random generator, so the demo looks the same every time.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// Meals: mostly 2 a day, some skipped or half; a guest now and then. Up to today only (later days fill as
// their cutoffs pass, like in real use).
const meals = [];
for (let d = 1; d <= todayDay; d++)
  for (const member of ids) {
    const r = rand();
    const b = r < 0.12 ? 0 : r < 0.18 ? 0.5 : 1;
    const dn = rand() < 0.08 ? 0 : 1;
    meals.push({
      member,
      date: day(d),
      b,
      d: dn,
      gb: 0,
      gd: rand() < 0.04 ? 1 : 0,
    });
  }

const items = [
  "chal 25 kg",
  "murgi 2 kg, alu, peyaj",
  "rui mach 1.5 kg, sobji",
  "dim 12 ta, dal 1 kg",
  "tel 2 liter, moshla",
  "lau, begun, potol, kacha morich",
  "gorur mangsho 1 kg",
  "sobji, lebu, dhonepata",
  "atta, chini, cha pata",
  "ilish mach (shukrobar)",
];
const shoppers = [
  byName("Rafi"),
  byName("Rahim"),
  byName("Karim"),
  byName("Sabbir"),
];
const bazar = [];
for (let d = 1; d <= todayDay; d += rand() < 0.5 ? 1 : 2) {
  const who = shoppers[Math.floor(rand() * shoppers.length)];
  bazar.push({
    date: day(d),
    amount: (150 + Math.round(rand() * 14) * 100) * 100,
    note: items[Math.floor(rand() * items.length)],
    shoppers:
      rand() < 0.3 ? [who, shoppers[(shoppers.indexOf(who) + 1) % 4]] : [who],
  });
}

// Deposits in three rounds, like a paper khata (1st, 9th, 17th).
const deposits = [];
for (const [round, first] of [
  [0, 1],
  [1, 9],
  [2, 17],
] as const)
  if (first <= todayDay)
    for (const member of ids)
      deposits.push({
        member,
        date: day(first),
        amount:
          (round === 0 ? 2000 : 1000 + Math.round(rand() * 8) * 100) * 100,
        type: "deposit",
      });

const equal = (total: number): Record<string, number> =>
  Object.fromEntries(ids.map((m) => [m, Math.round(total / ids.length) * 100]));
const bills = [
  {
    category_key: "rent",
    category_name: "Rent",
    amount: 0,
    collector: byName("Rafi"),
    shares: equal(20000),
    paid: true,
  },
  {
    category_key: "internet",
    category_name: "Internet",
    amount: 0,
    collector: byName("Karim"),
    shares: equal(1000),
    paid: false,
  },
  {
    category_key: "electricity",
    category_name: "Electricity",
    amount: 0,
    collector: byName("Karim"),
    shares: equal(1800),
    paid: false,
  },
  {
    category_key: "cook",
    category_name: "Cook",
    amount: 0,
    collector: byName("Rahim"),
    shares: equal(3500),
    paid: true,
  },
].map((b) => ({
  ...b,
  amount: Object.values(b.shares).reduce((a, x) => a + x, 0),
}));

const { error } = await admin.rpc("apply_import", {
  p_mess_id: mess!.id,
  p_month_id: monthRow!.id,
  p_actor: mess!.created_by,
  p_plan: {
    source: "excel",
    new_members: [],
    joined_on: ids.map((member) => ({ member, joined_on: day(1) })),
    meals,
    deposits,
    bazar,
    bills,
    aliases: [],
    summary: {},
  },
});
if (error) throw error;
console.log(
  `Demo month filled: ${meals.length} meal days, ${bazar.length} bazar entries, ${deposits.length} deposits, ${bills.length} bills.`,
);
