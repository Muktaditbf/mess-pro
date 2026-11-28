// Pure money logic for one mess month. No I/O. All money is integer poisha (1 taka = 100 poisha).
// Formulas: docs/ARCHITECTURE.md, "The money model".

export type LedgerMember = {
  id: string;
  /** Days in this month between joined_on and left_on (inclusive). */
  daysStayed: number;
  /** breakfast + dinner + guest meals for the month. Halves allowed (each meal can be ½). */
  meals: number;
  openingBalance: number;
};

export type LedgerInput = {
  /** In join order (then id). Rounding ties go to earlier members, so results never change between runs. */
  members: LedgerMember[];
  /** Approved bazar entries only. paidBy = member id, or null for mess cash. */
  bazar: { amount: number; paidBy: string | null }[];
  /**
   * Bills of the month. paidBy = member id, or null for mess cash.
   * shares = a set amount per member (must add up to amount); without it the bill is split by days stayed.
   */
  bills: {
    amount: number;
    paidBy: string | null;
    shares?: Record<string, number>;
  }[];
  /** Confirmed deposits and refunds only. */
  deposits: { memberId: string; amount: number; type: "deposit" | "refund" }[];
  /**
   * "pool" (default): bills are paid from the meal money and come off balances.
   * "separate": each person pays their bill share to the bill's collector, so bills don't touch balances or
   * the cash in hand; shares are still worked out (for the bills board).
   */
  billsMode?: "pool" | "separate";
};

export type LedgerMemberResult = LedgerMember & {
  deposits: number;
  refunds: number;
  bazarPaidOwn: number;
  billsPaidOwn: number;
  mealCost: number;
  /** One share per bill, same order as input.bills. */
  billShares: number[];
  billShareTotal: number;
  credits: number;
  /** Positive: the mess owes the member. Negative: the member owes the mess. */
  balance: number;
};

export type LedgerResult = {
  totalMeals: number;
  totalDays: number;
  totalBazar: number;
  totalBills: number;
  /** Poisha per meal, may be fractional. Display only; never use it to compute costs. */
  mealRate: number;
  members: LedgerMemberResult[];
  cashInHand: number;
  /** Bazar that couldn't be shared because nobody ate (blocks closing the month). */
  unallocatedBazar: number;
  /** Bills that couldn't be shared because nobody stayed. */
  unallocatedBills: number;
};

function assertPoisha(value: number, what: string) {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${what} must be a whole number of poisha, got ${value}`);
  }
}

/**
 * Split `total` across `weights` so the parts add up exactly to `total`
 * (largest remainder method). Ties go to the lower index.
 */
export function allocate(total: number, weights: number[]): number[] {
  assertPoisha(total, "total");
  if (total < 0) throw new Error("total must not be negative");
  weights.forEach((w) => {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new Error(`weights must be whole numbers ≥ 0, got ${w}`);
    }
  });

  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);

  const parts = weights.map((w) => {
    const product = total * w;
    assertPoisha(product, "total × weight");
    const remainder = product % sum;
    return { base: (product - remainder) / sum, remainder };
  });

  let leftover = total - parts.reduce((a, p) => a + p.base, 0);
  const order = parts
    .map((p, i) => ({ i, remainder: p.remainder }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const result = parts.map((p) => p.base);
  for (const { i } of order) {
    if (leftover === 0) break;
    result[i] += 1;
    leftover -= 1;
  }
  return result;
}

/** Days of `year`-`month` (1–12) between joinedOn and leftOn inclusive. Dates are "YYYY-MM-DD". */
export function daysStayed(
  year: number,
  month: number,
  joinedOn: string,
  leftOn: string | null,
): number {
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  const monthStart = Date.UTC(year, month - 1, 1) / 86_400_000;
  const monthEnd = Date.UTC(year, month, 0) / 86_400_000;
  const from = Math.max(monthStart, day(joinedOn));
  const to = Math.min(monthEnd, leftOn ? day(leftOn) : monthEnd);
  return Math.max(0, to - from + 1);
}

export function computeLedger(input: LedgerInput): LedgerResult {
  const ids = new Set(input.members.map((m) => m.id));
  const checkMember = (id: string | null) => {
    if (id !== null && !ids.has(id)) throw new Error(`unknown member ${id}`);
  };
  for (const m of input.members) {
    assertPoisha(m.openingBalance, "openingBalance");
    if (!Number.isSafeInteger(m.meals * 2) || m.meals < 0)
      throw new Error("meals must be ≥ 0 in steps of ½");
  }
  for (const e of [...input.bazar, ...input.bills]) {
    assertPoisha(e.amount, "amount");
    if (e.amount <= 0) throw new Error("amounts must be positive");
    checkMember(e.paidBy);
  }
  for (const d of input.deposits) {
    assertPoisha(d.amount, "amount");
    if (d.amount <= 0) throw new Error("amounts must be positive");
    checkMember(d.memberId);
  }

  const separate = input.billsMode === "separate";
  const meals = input.members.map((m) => m.meals);
  const days = input.members.map((m) => m.daysStayed);
  const totalMeals = meals.reduce((a, b) => a + b, 0);
  const totalDays = days.reduce((a, b) => a + b, 0);
  const totalBazar = input.bazar.reduce((a, b) => a + b.amount, 0);
  const totalBills = input.bills.reduce((a, b) => a + b.amount, 0);

  // Work in half-meal units so ½ meals split exactly.
  const mealCosts = allocate(
    totalBazar,
    meals.map((m) => m * 2),
  );
  const sharesPerBill = input.bills.map((bill) => {
    if (!bill.shares) return allocate(bill.amount, days);
    let sum = 0;
    for (const [id, share] of Object.entries(bill.shares)) {
      checkMember(id);
      assertPoisha(share, "share");
      if (share < 0) throw new Error("shares must not be negative");
      sum += share;
    }
    if (sum !== bill.amount)
      throw new Error("custom shares must add up to the bill");
    return input.members.map((m) => bill.shares![m.id] ?? 0);
  });

  const sumFor = <T>(
    items: T[],
    match: (item: T) => boolean,
    amount: (item: T) => number,
  ) => items.filter(match).reduce((a, item) => a + amount(item), 0);

  const members = input.members.map((m, i): LedgerMemberResult => {
    const deposits = sumFor(
      input.deposits,
      (d) => d.memberId === m.id && d.type === "deposit",
      (d) => d.amount,
    );
    const refunds = sumFor(
      input.deposits,
      (d) => d.memberId === m.id && d.type === "refund",
      (d) => d.amount,
    );
    const bazarPaidOwn = sumFor(
      input.bazar,
      (b) => b.paidBy === m.id,
      (b) => b.amount,
    );
    const billsPaidOwn = sumFor(
      input.bills,
      (b) => b.paidBy === m.id,
      (b) => b.amount,
    );
    const billShares = sharesPerBill.map((shares) => shares[i]);
    const billShareTotal = billShares.reduce((a, b) => a + b, 0);
    const credits =
      m.openingBalance +
      deposits -
      refunds +
      bazarPaidOwn +
      (separate ? 0 : billsPaidOwn);
    return {
      ...m,
      deposits,
      refunds,
      bazarPaidOwn,
      billsPaidOwn,
      mealCost: mealCosts[i],
      billShares,
      billShareTotal,
      credits,
      balance: credits - mealCosts[i] - (separate ? 0 : billShareTotal),
    };
  });

  const cashInHand =
    input.members.reduce((a, m) => a + m.openingBalance, 0) +
    sumFor(
      input.deposits,
      (d) => d.type === "deposit",
      (d) => d.amount,
    ) -
    sumFor(
      input.deposits,
      (d) => d.type === "refund",
      (d) => d.amount,
    ) -
    sumFor(
      input.bazar,
      (b) => b.paidBy === null,
      (b) => b.amount,
    ) -
    (separate
      ? 0
      : sumFor(
          input.bills,
          (b) => b.paidBy === null,
          (b) => b.amount,
        ));

  return {
    totalMeals,
    totalDays,
    totalBazar,
    totalBills,
    mealRate: totalMeals > 0 ? totalBazar / totalMeals : 0,
    members,
    cashInHand,
    unallocatedBazar: totalMeals > 0 ? 0 : totalBazar,
    unallocatedBills:
      totalDays > 0
        ? 0
        : input.bills
            .filter((b) => !b.shares)
            .reduce((a, b) => a + b.amount, 0),
  };
}
