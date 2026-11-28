"use client";

import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { addCategory, deleteCategory } from "@/actions/money";
import { connectSheet, disconnectSheet } from "@/actions/sheets";
import { formatWhen } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { FieldError, useActionToast } from "@/components/action-feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSettings } from "../actions";
import { attempt, safe } from "@/lib/errors";

const safeUpdateSettings = safe(updateSettings);
const safeAddCategory = safe(addCategory);
const safeConnectSheet = safe(connectSheet);

export function SettingsForm(props: {
  name: string;
  address: string;
  breakfastCutoff: string;
  dinnerCutoff: string;
  billsMode: "pool" | "separate";
  whatsappLink: string;
}) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState(safeUpdateSettings, null);
  useActionToast(state, t("saved"));

  return (
    <form action={action} className="flex max-w-md flex-col gap-5">
      <div>
        <Label htmlFor="name">{t("name")}</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          defaultValue={props.name}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="address">
          {t("address")}{" "}
          <span className="font-normal text-ink-muted">({tc("optional")})</span>
        </Label>
        <Input
          id="address"
          name="address"
          maxLength={200}
          defaultValue={props.address}
          className="mt-2"
        />
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="font-heading text-[20px] font-semibold">
          {t("cutoffs")}
        </legend>
        <p className="text-[15px] text-ink-muted">{t("cutoffsHint")}</p>
        <div>
          <Label htmlFor="breakfastCutoff">{t("breakfastCutoff")}</Label>
          <Input
            id="breakfastCutoff"
            name="breakfastCutoff"
            type="time"
            required
            defaultValue={props.breakfastCutoff}
            className="mt-2 max-w-40"
          />
        </div>
        <div>
          <Label htmlFor="dinnerCutoff">{t("dinnerCutoff")}</Label>
          <Input
            id="dinnerCutoff"
            name="dinnerCutoff"
            type="time"
            required
            defaultValue={props.dinnerCutoff}
            className="mt-2 max-w-40"
          />
        </div>
      </fieldset>
      <div>
        <Label htmlFor="whatsappLink">{t("whatsappLink")}</Label>
        <Input
          id="whatsappLink"
          name="whatsappLink"
          type="url"
          inputMode="url"
          placeholder="https://chat.whatsapp.com/…"
          defaultValue={props.whatsappLink}
          className="mt-2"
        />
        <p className="mt-1 text-[14px] text-ink-muted">
          {t("whatsappLinkHint")}
        </p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-heading text-[20px] font-semibold">
          {t("billsMode")}
        </legend>
        {(["separate", "pool"] as const).map((mode) => (
          <label
            key={mode}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[14px] border border-line px-4 py-3 has-checked:border-ink"
          >
            <input
              type="radio"
              name="billsMode"
              value={mode}
              defaultChecked={props.billsMode === mode}
              className="mt-1 size-5 accent-[var(--night)]"
            />
            <span>
              <span className="block text-[16px] font-medium">
                {t(mode === "separate" ? "billsSeparate" : "billsPool")}
              </span>
              <span className="block text-[14px] text-ink-muted">
                {t(mode === "separate" ? "billsSeparateHint" : "billsPoolHint")}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <FieldError
        id="settings-error"
        message={state && !state.ok ? te(state.error) : undefined}
      />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? tc("saving") : tc("save")}
      </Button>
    </form>
  );
}

export function BillTypes({
  categories,
}: {
  categories: { id: string; key: string | null; label: string }[];
}) {
  const t = useTranslations("settings");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState(safeAddCategory, null);
  const [removing, start] = useTransition();
  useActionToast(state, t("billTypeAdded"));

  const remove = (id: string) =>
    start(async () => {
      const result = await attempt(() => deleteCategory(id));
      if (result.ok) toast.success(t("billTypeRemoved"));
      else toast.error(te(result.error));
    });

  return (
    <section
      aria-labelledby="bill-types-heading"
      className="flex max-w-md flex-col gap-3"
    >
      <h2
        id="bill-types-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("billTypes")}
      </h2>
      <ul className="divide-y divide-line border-y border-line">
        {categories.map((c) => (
          <li
            key={c.id}
            className="flex min-h-12 items-center justify-between gap-3"
          >
            <span className="text-[16px]">{c.label}</span>
            <button
              type="button"
              aria-label={t("removeBillType", { name: c.label })}
              disabled={removing}
              onClick={() => remove(c.id)}
              className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-chili"
            >
              <X className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form action={action} className="flex items-end gap-2">
        <div className="flex-1">
          <Label htmlFor="bill-type-name">{t("addBillType")}</Label>
          <Input
            id="bill-type-name"
            name="name"
            required
            maxLength={40}
            className="mt-2"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {t("addBillType")}
        </Button>
      </form>
      <FieldError
        id="bill-type-error"
        message={state && !state.ok ? te(state.error) : undefined}
      />
    </section>
  );
}

export function GoogleSheetSettings({
  serviceEmail,
  sheetId,
  status,
  syncedAt,
  now: serverNow,
  editsDraftId,
  check,
}: {
  serviceEmail: string | null;
  sheetId: string | null;
  status: "disconnected" | "connected" | "error" | "edited";
  /** Hand edits found in the sheet, waiting for review (an import draft). */
  editsDraftId: string | null;
  syncedAt: string | null;
  now: string;
  /** The sheet's own formula results that differ from the app's, one per line (null: they match). */
  check: string | null;
}) {
  const t = useTranslations("settings");
  const now = useNow(serverNow);
  const te = useTranslations("errors");
  const locale = useLocale();
  const [state, action, connecting] = useActionState(safeConnectSheet, null);
  const [removing, start] = useTransition();
  useActionToast(state, t("connectedToast"));

  const copy = async () => {
    if (!serviceEmail) return;
    try {
      await navigator.clipboard.writeText(serviceEmail);
      toast.success(t("emailCopied"));
    } catch {
      toast.message(serviceEmail);
    }
  };
  const disconnect = () =>
    start(async () => {
      const result = await attempt(disconnectSheet);
      if (result.ok) toast.success(t("disconnected"));
      else toast.error(te(result.error));
    });

  return (
    <section
      aria-labelledby="sheet-heading"
      className="flex max-w-xl flex-col gap-3"
    >
      <h2 id="sheet-heading" className="font-heading text-[20px] font-semibold">
        {t("sheetTitle")}
      </h2>
      <p className="text-[15px] text-ink-muted">{t("sheetHint")}</p>
      {!serviceEmail ? (
        <p className="text-[15px]">{t("notConfigured")}</p>
      ) : sheetId ? (
        <div className="flex flex-col gap-3">
          <p className="text-[16px] font-medium">
            {status === "error"
              ? t("lastError")
              : status === "edited"
                ? t("handEdits")
                : t("connected")}
            <span className="block text-[14px] font-normal text-ink-muted">
              {syncedAt
                ? t("lastSynced", { when: formatWhen(syncedAt, locale, now) })
                : t("notSynced")}
            </span>
          </p>
          {check && (
            <div
              role="status"
              className="rounded-block border-2 border-turmeric p-4 text-[15px]"
            >
              <p className="font-semibold">{t("checkDiffers")}</p>
              <ul className="mt-2 list-disc pl-5 text-ink-muted">
                {check.split("\n").map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {editsDraftId && (
            <Link
              href={{
                pathname: "/mess/import",
                query: { draft: editsDraftId },
              }}
              className={buttonVariants({ className: "self-start" })}
            >
              {t("reviewEdits")}
            </Link>
          )}
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://docs.google.com/spreadsheets/d/${sheetId}/edit`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium hover:bg-accent"
            >
              {t("openSheet")}
            </a>
            <Button variant="outline" disabled={removing} onClick={disconnect}>
              {t("disconnect")}
            </Button>
          </div>
        </div>
      ) : (
        <form action={action} className="flex flex-col gap-3">
          <ol className="list-decimal space-y-2 pl-5 text-[15px]">
            <li>{t("sheetStep1")}</li>
            <li>
              {t("sheetStep2")}
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <code className="rounded-lg bg-accent px-2 py-1 text-[14px] break-all">
                  {serviceEmail}
                </code>
                <Button type="button" variant="ghost" onClick={copy}>
                  {t("copyEmail")}
                </Button>
              </span>
            </li>
            <li>{t("sheetStep3")}</li>
          </ol>
          <div>
            <Label htmlFor="sheet-link">{t("sheetLink")}</Label>
            <Input
              id="sheet-link"
              name="link"
              type="url"
              required
              className="mt-2"
              placeholder="https://docs.google.com/spreadsheets/d/…"
            />
          </div>
          <FieldError
            id="sheet-error"
            message={state && !state.ok ? te(state.error) : undefined}
          />
          <Button type="submit" disabled={connecting} className="self-start">
            {t("connect")}
          </Button>
        </form>
      )}
    </section>
  );
}
