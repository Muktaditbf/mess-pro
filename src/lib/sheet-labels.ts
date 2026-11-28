import "server-only";
import { getTranslations } from "next-intl/server";
import { formatMonth } from "@/lib/format";
import type { OurSheetLabels } from "@/lib/month-report/our-sheet";
import type { SheetLabels } from "@/lib/month-report/sheet";

/** Translated labels for the Excel export and the Google Sheet. */
export async function sheetLabels(
  locale: string,
  messName: string,
  month: { year: number; month: number; status: "open" | "closed" },
  purpose: "excel" | "google",
): Promise<SheetLabels> {
  const [ts, tb, tm, tf, tmeals] = await Promise.all([
    getTranslations({ locale, namespace: "sheet" }),
    getTranslations({ locale, namespace: "balancesPage" }),
    getTranslations({ locale, namespace: "moneyPage" }),
    getTranslations({ locale, namespace: "forms" }),
    getTranslations({ locale, namespace: "mealsPage" }),
  ]);
  return {
    note: ts(purpose === "google" ? "googleNote" : "excelNote"),
    title: `${messName}, ${formatMonth(month.year, month.month, locale)}`,
    status: ts(month.status === "closed" ? "closed" : "open"),
    summary: ts("summary"),
    mealRate: tm("mealRate"),
    totalMeals: ts("totalMeals"),
    bazar: tm("bazar"),
    bills: tm("bills"),
    deposits: tm("deposits"),
    cashInHand: tm("cashInHand"),
    balances: tb("title"),
    member: tb("member"),
    days: tb("days"),
    meals: tb("meals"),
    mealCost: tb("mealCost"),
    billsShare: tb("bills"),
    billsDue: tb("billsDue"),
    collector: ts("collector"),
    paidIn: tb("paid"),
    opening: tb("opening"),
    balance: tb("balance"),
    total: tb("total"),
    mealSheet: tmeals("sheet"),
    date: tf("date"),
    amount: ts("amount"),
    what: tf("bazarNote"),
    paidFrom: tf("paidFrom"),
    shoppedBy: ts("shoppedBy"),
    split: ts("split"),
    byDays: tf("splitDays"),
    messCash: tm("paidByCash"),
    entryStatus: (s) => ts(s),
    type: tf("type"),
    note2: tf("note"),
    everyMonth: tm("recurring"),
    yes: ts("yes"),
    methodLabel: tf("method"),
    method: (m) => tf(m),
    depositType: (t) => tf(t === "deposit" ? "deposit" : "refund"),
    trxId: tf("trxId"),
  };
}

/** Labels for the "Our sheet" tab (src/lib/month-report/our-sheet.ts). */
export async function ourSheetLabels(
  locale: string,
  messName: string,
  month: { year: number; month: number },
): Promise<OurSheetLabels> {
  const t = await getTranslations({ locale, namespace: "ourSheet" });
  return {
    tabName: t("tab"),
    title: `${messName}, ${formatMonth(month.year, month.month, locale)}`,
    deposits: t("deposits"),
    sl: t("sl"),
    name: t("name"),
    round: (n, from, to) => t("round", { n, from, to }),
    total: t("total"),
    mealTable: t("mealTable"),
    date: t("date"),
    subTotal: t("subTotal"),
    personal: t("personal"),
    deposit: t("deposit"),
    cost: t("cost"),
    balance: t("balance"),
    mealRate: t("mealRate"),
    totalMeals: t("totalMeals"),
    cashInHand: t("cashInHand"),
    bazarHeading: t("bazarHeading"),
    description: t("description"),
    amount: t("amount"),
    bills: t("bills"),
    nobody: t("nobody"),
  };
}
