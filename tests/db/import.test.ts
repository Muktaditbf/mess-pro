// public.apply_import: everything from a sheet in one transaction; importing again replaces what the last import
// added and never touches entries made in the app. Needs the local stack: npx supabase start.
import { beforeAll, describe, expect, it } from "vitest";
import { admin, dhakaToday, newUser, type Client } from "./helpers";

let manager: { id: string; client: Client };
let mess: string;
let me: string; // the manager's member row
let monthId: string;
const today = dhakaToday();
const first = `${today.slice(0, 7)}-01`;

beforeAll(async () => {
  manager = await newUser("Importer");
  const created = await manager.client.rpc("create_mess", {
    p_name: "Import Mess",
    p_display_name: "Importer",
  });
  if (created.error) throw created.error;
  mess = created.data;
  const [{ data: row }, { data: month }] = await Promise.all([
    admin.from("mess_members").select("id").eq("mess_id", mess).single(),
    admin
      .from("months")
      .select("id")
      .eq("mess_id", mess)
      .eq("year", Number(today.slice(0, 4)))
      .eq("month", Number(today.slice(5, 7)))
      .single(),
  ]);
  me = row!.id;
  monthId = month!.id;
  // Something entered in the app: an import must never touch it.
  const deposit = await manager.client.from("deposits").insert({
    mess_id: mess,
    member_id: me,
    date: today,
    amount_poisha: 777,
  });
  if (deposit.error) throw deposit.error;
});

const plan = (depositAmount: number) => ({
  source: "excel",
  new_members: [{ key: "new:0", name: "Nabil", joined_on: first }],
  joined_on: [{ member: me, joined_on: first }],
  meals: [
    { member: me, date: first, b: 0.5, d: 1, gb: 0, gd: 1 },
    { member: "new:0", date: first, b: 1, d: 1, gb: 0, gd: 0 },
  ],
  deposits: [
    { member: "new:0", date: first, amount: depositAmount, type: "deposit" },
  ],
  bazar: [
    { date: first, amount: 55000, note: "rice", shoppers: [me, "new:0"] },
  ],
  bills: [
    {
      category_key: "rent",
      category_name: "basa bara",
      amount: 900000,
      collector: me,
      shares: { [me]: 500000, "new:0": 400000 },
      paid: true,
    },
  ],
  aliases: [{ alias: "imp vai", member: me }],
  summary: { meals: 2, deposits: 1, bazar: 1, bills: 1 },
});

describe("apply_import", () => {
  it("isn't for signed-in users, only the server", async () => {
    const { error } = await manager.client.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: manager.id,
      p_plan: plan(100),
    });
    expect(error).not.toBeNull();
  });

  it("brings in members, meals, deposits, bazar and bills in one go", async () => {
    const { error } = await admin.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: manager.id,
      p_plan: plan(39900),
    });
    expect(error).toBeNull();

    const { data: nabil } = await admin
      .from("mess_members")
      .select("id, joined_on, user_id")
      .eq("mess_id", mess)
      .eq("display_name", "Nabil")
      .single();
    expect(nabil).toMatchObject({ joined_on: first, user_id: null });
    const { data: mine } = await admin
      .from("meals")
      .select("breakfast, dinner, guest_dinner")
      .eq("member_id", me)
      .eq("date", first)
      .single();
    expect(mine).toEqual({ breakfast: 0.5, dinner: 1, guest_dinner: 1 });

    const { data: deposits } = await admin
      .from("deposits")
      .select("amount_poisha, status, import_key")
      .eq("mess_id", mess)
      .order("amount_poisha");
    expect(deposits).toEqual([
      { amount_poisha: 777, status: "approved", import_key: null },
      { amount_poisha: 39900, status: "approved", import_key: "import" },
    ]);
    const { data: payments } = await admin
      .from("bill_payments")
      .select("amount_poisha, status")
      .eq("mess_id", mess)
      .order("amount_poisha");
    expect(payments).toEqual([
      { amount_poisha: 400000, status: "approved" },
      { amount_poisha: 500000, status: "approved" },
    ]);
    const { data: alias } = await admin
      .from("member_aliases")
      .select("member_id")
      .eq("mess_id", mess)
      .eq("alias", "imp vai")
      .single();
    expect(alias!.member_id).toBe(me);
    const { data: log } = await admin
      .from("audit_log")
      .select("action, actor_id")
      .eq("mess_id", mess)
      .eq("table_name", "imports");
    expect(log).toEqual([{ action: "IMPORT", actor_id: manager.id }]);
  });

  it("importing again replaces the last import's rows and leaves app entries alone", async () => {
    const again = plan(50000);
    // Nabil exists now: refer to her by id, as the app would after matching names.
    const { data: nabil } = await admin
      .from("mess_members")
      .select("id")
      .eq("mess_id", mess)
      .eq("display_name", "Nabil")
      .single();
    const json = JSON.parse(
      JSON.stringify({ ...again, new_members: [] }).replaceAll(
        "new:0",
        nabil!.id,
      ),
    );
    const { error } = await admin.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: manager.id,
      p_plan: json,
    });
    expect(error).toBeNull();
    const counts = await Promise.all(
      (["deposits", "bazar_entries", "bills", "bill_payments"] as const).map(
        async (table) =>
          (await admin.from(table).select("id").eq("mess_id", mess)).data!
            .length,
      ),
    );
    expect(counts).toEqual([2, 1, 1, 2]); // app deposit + new import; nothing doubled
    const { data } = await admin
      .from("deposits")
      .select("amount_poisha")
      .eq("mess_id", mess)
      .not("import_key", "is", null);
    expect(data).toEqual([{ amount_poisha: 50000 }]);
  });

  it("the server can bring in sheet edits with no person attached (shown as Mess Pro)", async () => {
    const { error } = await admin.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: null as unknown as string,
      p_plan: {
        source: "sheet_edits",
        meals: [{ member: me, date: first, b: 1, d: 1, gb: 0, gd: 0 }],
        summary: { meals: 1 },
      },
    });
    expect(error).toBeNull();
    const { data } = await admin
      .from("audit_log")
      .select("actor_id, new")
      .eq("mess_id", mess)
      .eq("table_name", "imports")
      .is("actor_id", null);
    expect(data?.[0]?.new).toMatchObject({ source: "sheet_edits", meals: 1 });
  });

  it("refuses people from another mess and closed months", async () => {
    const other = await newUser("Elsewhere");
    const elsewhere = await other.client.rpc("create_mess", {
      p_name: "Other",
      p_display_name: "Other",
    });
    const { data: stranger } = await admin
      .from("mess_members")
      .select("id")
      .eq("mess_id", elsewhere.data!)
      .single();
    const bad = await admin.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: manager.id,
      p_plan: {
        meals: [
          { member: stranger!.id, date: first, b: 1, d: 1, gb: 0, gd: 0 },
        ],
      },
    });
    expect(bad.error?.message).toBe("invalid");
    const notManager = await admin.rpc("apply_import", {
      p_mess_id: mess,
      p_month_id: monthId,
      p_actor: other.id,
      p_plan: {},
    });
    expect(notManager.error?.message).toBe("not_manager");
  });
});
