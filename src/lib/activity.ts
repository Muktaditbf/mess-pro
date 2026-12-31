// Turns audit_log rows into plain sentences. Pure: rows + lookups in, message key + values out.

export type AuditRow = {
  id: number;
  table_name: string;
  action: string;
  actor_id: string | null;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  created_at: string;
};

export type ActivityContext = {
  actorName: (userId: string | null) => string;
  memberName: (memberId: unknown) => string;
  /** Member row id → user id, to tell "their own" changes apart. */
  memberUserId: (memberId: unknown) => string | null;
  money: (poisha: unknown) => string;
  date: (iso: unknown) => string;
  time: (hhmm: unknown) => string;
  month: (year: unknown, month: unknown) => string;
  mealName: (meal: "breakfast" | "dinner") => string;
  category: (categoryId: unknown) => string;
  /** Bill id → its type ("Rent"), for bill payments. */
  bill: (billId: unknown) => string;
};

export type Sentence = { key: string; values: Record<string, string> };

/** Activity filter groups. */
export const KINDS = {
  meals: ["meals", "meal_requests"],
  money: [
    "bazar_entries",
    "deposits",
    "bills",
    "bill_payments",
    "previous_balance",
  ],
  members: ["mess_members", "join_requests", "mess_invites"],
  signins: ["auth"],
  mess: [
    "messes",
    "months",
    "bazar_duty",
    "bill_categories",
    "mess_contacts",
    "imports",
  ],
} as const;
export type Kind = keyof typeof KINDS;

const str = (v: unknown) => (v == null ? "" : String(v));

export function describe(row: AuditRow, ctx: ActivityContext): Sentence[] {
  const o = row.old ?? {};
  const n = row.new ?? {};
  const actor = ctx.actorName(row.actor_id);
  const s = (key: string, values: Record<string, string> = {}): Sentence => ({
    key,
    values: { actor, ...values },
  });
  const changed = (field: string) =>
    row.action === "UPDATE" && str(o[field]) !== str(n[field]);

  switch (row.table_name) {
    case "auth":
      return [s("signIn")];

    case "meals": {
      if (row.action !== "UPDATE") return [];
      const own = ctx.memberUserId(n.member_id) === row.actor_id;
      const values = {
        member: ctx.memberName(n.member_id),
        date: ctx.date(n.date),
      };
      const out: Sentence[] = [];
      for (const meal of ["breakfast", "dinner"] as const) {
        if (changed(meal)) {
          const v = Number(n[meal]);
          const key = `meal${v === 1 ? "On" : v === 0 ? "Off" : "Half"}${own ? "Self" : ""}`;
          out.push(s(key, { ...values, meal: ctx.mealName(meal) }));
        }
        const guest = meal === "breakfast" ? "guest_breakfast" : "guest_dinner";
        if (changed(guest)) {
          out.push(
            s("guests", {
              ...values,
              meal: ctx.mealName(meal),
              count: str(n[guest]),
            }),
          );
        }
      }
      return out;
    }

    case "bazar_entries": {
      const row_ = row.action === "DELETE" ? o : n;
      const values = {
        amount: ctx.money(row_.amount_poisha),
        date: ctx.date(row_.date),
      };
      if (row.action === "INSERT")
        return [
          s(
            n.status === "pending" ? "bazarAddedPending" : "bazarAdded",
            values,
          ),
        ];
      if (row.action === "DELETE") return [s("bazarDeleted", values)];
      if (changed("status") && n.status === "approved")
        return [s("bazarApproved", values)];
      if (changed("status") && n.status === "rejected")
        return [s("bazarRejected", values)];
      if (changed("amount_poisha")) {
        return [
          s("bazarChanged", {
            date: values.date,
            old: ctx.money(o.amount_poisha),
            new: ctx.money(n.amount_poisha),
          }),
        ];
      }
      return [s("bazarEdited", values)];
    }

    case "deposits": {
      const row_ = row.action === "DELETE" ? o : n;
      const values = {
        amount: ctx.money(row_.amount_poisha),
        member: ctx.memberName(row_.member_id),
      };
      if (row.action === "INSERT") {
        if (n.type === "refund") return [s("refundAdded", values)];
        return [
          s(
            n.status === "pending" ? "depositAddedPending" : "depositAdded",
            values,
          ),
        ];
      }
      if (row.action === "DELETE") return [s("depositDeleted", values)];
      if (changed("status") && n.status === "approved")
        return [s("depositApproved", values)];
      if (changed("status") && n.status === "rejected")
        return [s("depositRejected", values)];
      if (changed("amount_poisha")) {
        return [
          s("depositChanged", {
            member: values.member,
            old: ctx.money(o.amount_poisha),
            new: ctx.money(n.amount_poisha),
          }),
        ];
      }
      return [s("depositEdited", values)];
    }

    case "previous_balance": {
      const amount = Number(n.amount_poisha);
      const key =
        amount < 0 ? "dueSet" : amount > 0 ? "extraSet" : "previousRemoved";
      return [
        s(key, {
          member: ctx.memberName(n.member_id),
          amount: ctx.money(Math.abs(amount)),
        }),
      ];
    }

    case "bills": {
      const row_ = row.action === "DELETE" ? o : n;
      const values = {
        amount: ctx.money(row_.amount_poisha),
        category: ctx.category(row_.category_id),
      };
      if (row.action === "INSERT") return [s("billAdded", values)];
      if (row.action === "DELETE") return [s("billDeleted", values)];
      if (changed("amount_poisha")) {
        return [
          s("billChanged", {
            category: values.category,
            old: ctx.money(o.amount_poisha),
            new: ctx.money(n.amount_poisha),
          }),
        ];
      }
      return [s("billEdited", values)];
    }

    case "meal_requests": {
      const row_ = row.action === "DELETE" ? o : n;
      const values = {
        member: ctx.memberName(row_.member_id),
        date: row_.kind === "default" ? "" : ctx.date(row_.date),
      };
      const regular = row_.kind === "default" ? "Regular" : "";
      if (row.action === "INSERT") return [s(`mealAsked${regular}`, values)];
      if (row.action === "DELETE")
        return [s(`mealAskWithdrawn${regular}`, values)];
      if (changed("status"))
        return [
          s(
            `mealAsk${n.status === "approved" ? "Approved" : "Rejected"}${regular}`,
            values,
          ),
        ];
      if (changed("change")) return [s(`mealAsked${regular}`, values)];
      return [];
    }

    case "imports":
      if (n.source === "sheet_edits")
        return [
          s("sheetEditsApplied", {
            month: ctx.month(n.year, n.month),
            meals: str(n.meals ?? 0),
          }),
        ];
      return [
        s("imported", {
          month: ctx.month(n.year, n.month),
          meals: str(n.meals ?? 0),
          deposits: str(n.deposits ?? 0),
          bazar: str(n.bazar ?? 0),
          bills: str(n.bills ?? 0),
        }),
      ];

    case "bill_payments": {
      const row_ = row.action === "DELETE" ? o : n;
      const values = {
        member: ctx.memberName(row_.member_id),
        amount: ctx.money(row_.amount_poisha),
        bill: ctx.bill(row_.bill_id),
      };
      if (row.action === "INSERT")
        return [
          s(
            n.status === "pending"
              ? "billPaymentClaimed"
              : "billPaymentRecorded",
            values,
          ),
        ];
      if (row.action === "DELETE") return [s("billPaymentRemoved", values)];
      if (changed("status"))
        return [
          s(
            n.status === "approved"
              ? "billPaymentConfirmed"
              : "billPaymentRejected",
            values,
          ),
        ];
      return [];
    }

    case "mess_members": {
      const member = str(n.display_name || o.display_name);
      if (row.action === "INSERT") {
        return [
          n.user_id && n.user_id === row.actor_id
            ? s("memberJoined", { member })
            : s("memberAdded", { member }),
        ];
      }
      if (row.action !== "UPDATE") return [s("other")];
      const out: Sentence[] = [];
      if (changed("user_id") && !o.user_id && n.user_id)
        out.push(s("accountLinked", { member }));
      if (changed("display_name"))
        out.push(s("renamed", { old: str(o.display_name), new: member }));
      if (changed("role"))
        out.push(
          s(n.role === "manager" ? "madeManager" : "removedManager", {
            member,
          }),
        );
      if (changed("left_on")) {
        out.push(
          n.left_on
            ? s("lastDaySet", { member, date: ctx.date(n.left_on) })
            : s("lastDayCleared", { member }),
        );
      }
      if (changed("default_breakfast") || changed("default_dinner"))
        out.push(s("defaultsChanged", { member }));
      if (changed("sort_order")) out.push(s("memberMoved", { member }));
      return out;
    }

    case "join_requests": {
      const member = str(n.display_name || o.display_name);
      if (row.action === "INSERT") return [s("joinRequested", { member })];
      if (changed("status") && n.status === "approved")
        return [s("joinApproved", { member })];
      if (changed("status") && n.status === "rejected")
        return [s("joinRejected", { member })];
      return [];
    }

    case "mess_invites": {
      if (row.action === "INSERT")
        return [
          s(n.role === "manager" ? "invitedManager" : "invited", {
            email: str(n.display_name),
          }),
        ];
      if (row.action === "DELETE")
        return [s("inviteCancelled", { email: str(o.display_name) })];
      return [];
    }

    case "months": {
      const month = ctx.month(n.year, n.month);
      if (changed("status") && n.status === "closed")
        return [s("monthClosed", { month })];
      if (changed("status") && n.status === "open")
        return [s("monthReopened", { month, reason: str(n.reopen_reason) })];
      return [];
    }

    case "messes": {
      if (row.action !== "UPDATE") return [];
      const out: Sentence[] = [];
      for (const meal of ["breakfast", "dinner"] as const) {
        const field = `${meal}_cutoff`;
        if (changed(field)) {
          out.push(
            s("cutoffChanged", {
              meal: ctx.mealName(meal),
              old: ctx.time(o[field]),
              new: ctx.time(n[field]),
            }),
          );
        }
      }
      if (changed("invite_code")) out.push(s("inviteCodeChanged"));
      if (changed("sheet_id"))
        out.push(s(n.sheet_id ? "sheetConnected" : "sheetDisconnected"));
      if (changed("name") || changed("address")) out.push(s("settingsChanged"));
      if (changed("bills_mode"))
        out.push(
          s(n.bills_mode === "pool" ? "billsModePool" : "billsModeSeparate"),
        );
      return out;
    }

    case "bazar_duty": {
      const row_ = row.action === "DELETE" ? o : n;
      if (row.action === "DELETE")
        return [s("dutyRemoved", { date: ctx.date(row_.date) })];
      return [
        s("dutySet", {
          member: ctx.memberName(row_.member_id),
          date: ctx.date(row_.date),
        }),
      ];
    }

    case "bill_categories": {
      const category = str((row.action === "DELETE" ? o : n).name);
      if (!category) return [];
      if (row.action === "INSERT") return [s("categoryAdded", { category })];
      if (row.action === "DELETE") return [s("categoryDeleted", { category })];
      return [s("categoryChanged", { category })];
    }

    case "mess_contacts": {
      if (row.action === "INSERT")
        return [s("contactAdded", { name: str(n.name) })];
      if (row.action === "DELETE")
        return [s("contactRemoved", { name: str(o.name) })];
      return [];
    }

    default:
      return []; // e.g. bill_shares: the bill's own row already says what changed
  }
}
