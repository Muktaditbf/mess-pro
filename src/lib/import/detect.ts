// Finds a mess month inside a spreadsheet (Excel file or Google Sheet), whatever the layout: the daily meal grid,
// deposits (in rounds or as a list), the bazar list and bill blocks like "wifi bill (rakib)". Pure: a grid of
// cells in, what was found out. Names stay as written in the sheet; matching them to members happens later.

/** One cell: text, a number, or an ISO date ("2026-11-03"). Excel dates are converted before this. */
export type Cell = string | number | null;
export type Grid = Cell[][];

export type FoundMeal = { name: string; date: string; total: number };
export type FoundDeposit = {
  name: string;
  date: string;
  amount: number; // taka
  type: "deposit" | "refund";
};
export type FoundBazar = {
  date: string;
  names: string[];
  note: string;
  amount: number; // taka
};
export type FoundBill = {
  title: string;
  collector: string | null;
  categoryKey: BillKey | null;
  entries: { name: string; amount: number }[]; // taka
};
export type Found = {
  /** "2026-11": from the meal grid's dates, else the other tables. */
  month: string | null;
  meals: FoundMeal[];
  deposits: FoundDeposit[];
  bazar: FoundBazar[];
  bills: FoundBill[];
  /** Plain-language notes for the preview, e.g. a date outside the month that was moved inside it. */
  notes: Note[];
};
export type Note =
  | { kind: "dateMoved"; what: "bazar" | "deposit"; from: string; to: string }
  | { kind: "oddMeal"; name: string; date: string; value: string };

export type BillKey =
  "rent" | "gas" | "electricity" | "internet" | "cook" | "other";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Text as the comparison key: lowercase, Bangla digits as ASCII, single spaces. */
export function clean(value: Cell): string {
  if (value === null) return "";
  return [...String(value)]
    .map((ch) => {
      const i = BANGLA_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** A number in a cell: 2, "1.5", "১.৫", "½", "৳ 1,250". Null when it isn't one. */
export function numberIn(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = clean(value)
    .replace(/^(৳|tk\.?|taka)\s*/, "")
    .replace(/,/g, "");
  if (text === "½") return 0.5;
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

/** "2026-11-03", a spreadsheet date number (Google), or "3/11/2026", "03-11-26" (day first). */
export function dateIn(value: Cell): string | null {
  if (typeof value === "number") {
    // Spreadsheet serial days since 1899-12-30, plausible years only.
    if (value < 36526 || value > 73051 || !Number.isInteger(value)) return null;
    return new Date(Date.UTC(1899, 11, 30) + value * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }
  const text = clean(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
  if (!dmy) return null;
  const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
  const month = Number(dmy[2]);
  const day = Number(dmy[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Header words, in English, Bangla and the spellings people actually use.
export const WORDS = {
  date: ["date", "তারিখ", "day", "দিন"],
  name: ["name", "member", "নাম", "সদস্য", "shopped by", "বাজার করেছেন", "who"],
  amount: [
    "amount",
    "amount (৳)",
    "টাকা",
    "টাকা (৳)",
    "taka",
    "tk",
    "cost",
    "খরচ",
  ],
  description: [
    "description",
    "what was bought",
    "কী কেনা হয়েছে",
    "item",
    "items",
    "iteams",
    "details",
    "বিবরণ",
    "note",
    "নোট",
  ],
  total: ["total", "মোট", "sum", "sub total", "grand total", "total cost"],
  status: ["status", "অবস্থা"],
  type: ["type", "ধরন"],
  refund: ["refund", "ফেরত"],
  skipStatus: ["pending", "rejected", "অপেক্ষায়", "বাতিল"],
};
export const isWord = (cell: Cell, list: string[]) =>
  list.includes(clean(cell));
export const startsTotal = (cell: Cell) =>
  WORDS.total.some((w) => clean(cell) === w || clean(cell).startsWith(`${w} `));

const at = (grid: Grid, r: number, c: number): Cell => grid[r]?.[c] ?? null;

/** Cells a table was found in (rows r0..r1, columns c0..c1), so other finders don't read them again. */
type Region = { r0: number; r1: number; c0: number; c1: number };
const inside = (regions: Region[], r: number, c: number) =>
  regions.some((x) => r >= x.r0 && r <= x.r1 && c >= x.c0 && c <= x.c1);
const width = (grid: Grid) => Math.max(0, ...grid.map((row) => row.length));

/** Most common "YYYY-MM" among dates. */
function mainMonth(dates: string[]): string | null {
  const counts = new Map<string, number>();
  for (const d of dates)
    counts.set(d.slice(0, 7), (counts.get(d.slice(0, 7)) ?? 0) + 1);
  let best: string | null = null;
  for (const [m, n] of counts) if (!best || n > counts.get(best)!) best = m;
  return best;
}

function lastDay(month: string) {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** A name-like header: has a letter, isn't a known word or a date. */
export function looksLikeName(cell: Cell) {
  const text = clean(cell);
  if (!text || text.length > 40 || dateIn(cell) || numberIn(cell) !== null)
    return false;
  if (
    Object.values(WORDS).some((list) => list.includes(text)) ||
    startsTotal(cell)
  )
    return false;
  return /\p{L}/u.test(text);
}

// ---------------------------------------------------------------- the daily meal grid
// A "Date" header with people's names to its right; each row below: a date, then each person's meals that day.
function findMealGrid(grid: Grid) {
  const result: { meals: FoundMeal[]; notes: Note[]; region?: Region } = {
    meals: [],
    notes: [],
  };
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
      if (!isWord(at(grid, r, c), WORDS.date)) continue;
      const people: { col: number; name: string }[] = [];
      for (let k = c + 1; k < width(grid); k++) {
        const cell = at(grid, r, k);
        if (startsTotal(cell) || cell === null) break;
        if (!looksLikeName(cell)) break;
        people.push({ col: k, name: String(cell).trim() });
      }
      if (people.length < 2) continue;
      // Rows below with a date in the date column.
      const rows: { date: string; r: number }[] = [];
      for (let k = r + 1; k < grid.length; k++) {
        const date = dateIn(at(grid, k, c));
        if (!date) {
          if (at(grid, k, c) === null && rows.length === 0) continue;
          break;
        }
        rows.push({ date, r: k });
      }
      if (rows.length < 3) continue;
      // Meal counts are small: a grid of money (bigger numbers) is something else.
      const values = rows.flatMap(({ r: k }) =>
        people
          .map((p) => numberIn(at(grid, k, p.col)))
          .filter((v): v is number => v !== null),
      );
      if (values.length === 0 || values.some((v) => v < 0 || v > 30)) continue;
      const month = mainMonth(rows.map((x) => x.date));
      result.region = {
        r0: r,
        r1: rows[rows.length - 1].r,
        c0: c,
        c1: people[people.length - 1].col,
      };
      for (const { date, r: k } of rows) {
        if (date.slice(0, 7) !== month) continue; // e.g. a "1 December" row of zeros at the end
        for (const p of people) {
          const raw = at(grid, k, p.col);
          if (raw === null || clean(raw) === "") continue; // blank: leave the app's value alone
          const total = numberIn(raw);
          if (total === null || total < 0 || (total * 2) % 1 !== 0) {
            result.notes.push({
              kind: "oddMeal",
              name: p.name,
              date,
              value: String(raw),
            });
            continue;
          }
          result.meals.push({ name: p.name, date, total });
        }
      }
      return result;
    }
  }
  return result;
}

// ---------------------------------------------------------------- deposits
// Rounds: "Name | dep1(1-8) | dep2(9-16) | … | Total", one row per person. The round's first day is its date.
export const ROUND = /^(dep|deposit|জমা)\s*\d|\(\s*\d{1,2}\s*-\s*\d{1,2}\s*\)/i;

function findDepositRounds(
  grid: Grid,
  month: string | null,
  regions: Region[],
) {
  const found: FoundDeposit[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
      if (!isWord(at(grid, r, c), WORDS.name)) continue;
      const rounds: { col: number; day: number }[] = [];
      for (let k = c + 1; k < width(grid); k++) {
        const head = at(grid, r, k);
        if (head === null || startsTotal(head)) break;
        if (!ROUND.test(clean(head))) break;
        const range = /\(\s*(\d{1,2})\s*-/.exec(clean(head));
        rounds.push({ col: k, day: range ? Number(range[1]) : 1 });
      }
      if (rounds.length === 0) continue;
      let last = r;
      for (let k = r + 1; k < grid.length; k++) {
        const name = at(grid, k, c);
        if (name === null || startsTotal(name) || !looksLikeName(name)) break;
        last = k;
        for (const round of rounds) {
          const amount = numberIn(at(grid, k, round.col));
          if (!amount) continue;
          found.push({
            name: String(name).trim(),
            date: month ? `${month}-${String(round.day).padStart(2, "0")}` : "",
            // A minus is money the person owes: the same as a refund, never a smaller deposit.
            amount: Math.abs(amount),
            type: amount < 0 ? "refund" : "deposit",
          });
        }
      }
      regions.push({
        r0: r,
        r1: last,
        c0: c,
        c1: rounds[rounds.length - 1].col,
      });
      return found;
    }
  }
  return found;
}

/** A list with a header row: finds the columns we know about. */
function headerColumns(grid: Grid, r: number) {
  const cols: Partial<
    Record<
      "date" | "name" | "amount" | "description" | "status" | "type",
      number
    >
  > = {};
  for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
    const cell = at(grid, r, c);
    for (const key of [
      "date",
      "name",
      "amount",
      "description",
      "status",
      "type",
    ] as const) {
      if (cols[key] === undefined && isWord(cell, WORDS[key])) cols[key] = c;
    }
  }
  return cols;
}

/** The heading just above a table ("Deposits", "Daily Bazer Cost"), lowercased. */
function headingAbove(grid: Grid, r: number) {
  for (let k = r - 1; k >= Math.max(0, r - 2); k--) {
    const text = (grid[k] ?? []).map(clean).filter(Boolean).join(" ");
    if (text) return text;
  }
  return "";
}

// ---------------------------------------------------------------- lists: bazar (and deposits as a list)
function findLists(grid: Grid, regions: Region[]) {
  const bazar: FoundBazar[] = [];
  const deposits: FoundDeposit[] = [];
  const skip = (row: number, cols: ReturnType<typeof headerColumns>) =>
    cols.status !== undefined &&
    isWord(at(grid, row, cols.status), WORDS.skipStatus);
  for (let r = 0; r < grid.length; r++) {
    const cols = headerColumns(grid, r);
    if (cols.date === undefined || cols.amount === undefined) continue;
    const heading = headingAbove(grid, r);
    const isBazar =
      cols.description !== undefined ||
      /bazar|bazer|bajar|বাজার|cost/.test(heading);
    const isDeposit =
      !isBazar &&
      cols.name !== undefined &&
      /dep|জমা|refund|ফেরত/.test(heading + " ");
    if (!isBazar && !isDeposit) continue;
    const used = Object.values(cols);
    const region = {
      r0: r,
      r1: r,
      c0: Math.min(...used),
      c1: Math.max(...used),
    };
    regions.push(region);
    for (let k = r + 1; k < grid.length; k++) {
      const date = dateIn(at(grid, k, cols.date));
      const amount = numberIn(at(grid, k, cols.amount));
      if (!date) break; // "Total Cost" row or the end
      region.r1 = k;
      if (!amount || (isBazar && amount < 0) || skip(k, cols)) continue;
      const name =
        cols.name !== undefined
          ? String(at(grid, k, cols.name) ?? "").trim()
          : "";
      if (isBazar) {
        bazar.push({
          date,
          names: name
            .split(/[/,&]| and | ও /)
            .map((n) => n.trim())
            .filter(Boolean),
          note:
            cols.description !== undefined
              ? String(at(grid, k, cols.description) ?? "").trim()
              : "",
          amount,
        });
      } else if (name) {
        deposits.push({
          name,
          date,
          amount: Math.abs(amount),
          type:
            amount < 0 ||
            (cols.type !== undefined &&
              isWord(at(grid, k, cols.type), WORDS.refund))
              ? "refund"
              : "deposit",
        });
      }
    }
  }
  return { bazar, deposits };
}

// ---------------------------------------------------------------- bill blocks
// "wifi bill (rakib)" over rows of "name | amount", closed by a "Total" row: one bill, its collector, each
// person's part. The sheet lists what each person gave, so those are the shares (and, usually, already paid).
export const BILL_TITLE = /^(.+?)\s*\(([^()]*\p{L}[^()]*)\)\s*$/u;
export const CATEGORY_WORDS: [BillKey, RegExp][] = [
  ["rent", /basa|bara|vara|bhara|rent|house|ভাড়া|বাসা/],
  ["cook", /bua|buya|khala|cook|maid|বুয়া|খালা|রান্না/],
  ["internet", /wifi|wi-fi|net|internet|ওয়াইফাই|ইন্টারনেট/],
  ["electricity", /electric|current|bidyut|biddut|বিদ্যুৎ|কারেন্ট/],
  ["gas", /gas|গ্যাস/],
];

function findBills(grid: Grid, regions: Region[]) {
  const bills: FoundBill[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < (grid[r]?.length ?? 0); c++) {
      const cell = at(grid, r, c);
      if (typeof cell !== "string" || (c > 0 && at(grid, r, c - 1) === cell))
        continue; // merged-cell copies
      const title = BILL_TITLE.exec(cell.trim());
      if (!title || inside(regions, r, c)) continue; // e.g. "rice (25 kg)" in a bazar list
      const entries: { name: string; amount: number }[] = [];
      for (let k = r + 1; k < grid.length; k++) {
        const name = at(grid, k, c);
        if (name === null || startsTotal(name) || !looksLikeName(name)) break;
        let amount: number | null = null;
        for (
          let x = c + 1;
          x < Math.min(width(grid), c + 3) && amount === null;
          x++
        )
          amount = numberIn(at(grid, k, x));
        if (amount !== null && amount > 0)
          entries.push({ name: String(name).trim(), amount });
      }
      if (entries.length < 2) continue;
      const what = clean(title[1]);
      bills.push({
        title: title[1].trim(),
        collector: title[2].trim() || null,
        categoryKey:
          CATEGORY_WORDS.find(([, re]) => re.test(what))?.[0] ?? null,
        entries,
      });
    }
  }
  return bills;
}

/** Everything a sheet says about one month. */
export function detect(grid: Grid): Found {
  const regions: Region[] = [];
  const meals = findMealGrid(grid);
  if (meals.region) regions.push(meals.region);
  const lists = findLists(grid, regions);
  const month =
    mainMonth(meals.meals.map((m) => m.date)) ??
    mainMonth([
      ...lists.bazar.map((b) => b.date),
      ...lists.deposits.map((d) => d.date),
    ]);
  const rounds = findDepositRounds(grid, month, regions);
  const notes: Note[] = [...meals.notes];

  // Entries dated outside the month belong to it anyway (the sheet is one month): keep them, on its edge days.
  const inMonth = (date: string, what: "bazar" | "deposit") => {
    let to = date;
    if (month && date.slice(0, 7) !== month)
      to = date < `${month}-01` ? `${month}-01` : lastDay(month);
    if (to !== date) notes.push({ kind: "dateMoved", what, from: date, to });
    return to;
  };
  return {
    month,
    meals: meals.meals,
    deposits: [...rounds, ...lists.deposits].map((d) => ({
      ...d,
      date: d.date ? inMonth(d.date, "deposit") : d.date,
    })),
    bazar: lists.bazar.map((b) => ({ ...b, date: inMonth(b.date, "bazar") })),
    bills: findBills(grid, regions),
    notes,
  };
}
