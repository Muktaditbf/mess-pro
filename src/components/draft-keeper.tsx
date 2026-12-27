"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Saved = { at: number; fields: [name: string, value: string][] };
const DAY = 24 * 60 * 60 * 1000;

const inputs = (box: HTMLElement) =>
  [
    ...box.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      "input[name], select[name]",
    ),
  ].filter((el) => el.type !== "hidden" && el.type !== "file");
const isTick = (
  el: HTMLInputElement | HTMLSelectElement,
): el is HTMLInputElement => el.type === "radio" || el.type === "checkbox";

/** Puts saved values back the way typing would, so React-controlled fields notice too. */
function fill(box: HTMLElement, saved: Saved["fields"]) {
  for (const el of inputs(box)) {
    if (isTick(el)) {
      const on = saved.some(([n, v]) => n === el.name && v === el.value);
      if (el.checked !== on && (el.type === "checkbox" || on)) el.click();
      continue;
    }
    const value = saved.find(([n]) => n === el.name)?.[1];
    if (value === undefined || value === el.value) continue;
    // Already typed in (before the page was ready): theirs wins.
    if (el instanceof HTMLInputElement && el.value !== el.defaultValue)
      continue;
    const proto =
      el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/**
 * Keeps a half-filled form on this phone for a day (a call comes in, the browser closes the tab). Photos aren't kept.
 * `children` gets `clear`, to call once the entry is saved.
 */
export function DraftKeeper({
  id,
  children,
}: {
  /** Different for each form and person, so nobody sees someone else's draft. */
  id: string;
  children: (clear: () => void) => ReactNode;
}) {
  const t = useTranslations("forms");
  const key = `mp-draft-${id}`;
  const box = useRef<HTMLDivElement>(null);
  // Nothing is saved until the old draft has been read: otherwise fast typing would replace it, then be "restored".
  const busy = useRef(true);
  const [restored, setRestored] = useState(false);
  const [round, setRound] = useState(0);

  const clear = () => {
    try {
      localStorage.removeItem(key);
    } catch {}
  };

  useEffect(() => {
    let frame = 0;
    try {
      const saved: Saved | null = JSON.parse(localStorage.getItem(key) ?? "0");
      if (!saved || Date.now() - saved.at > DAY) {
        busy.current = false;
        return;
      }
      fill(box.current!, saved.fields);
      // Again on the next frame: "set each person's amount" only shows its fields after it's chosen.
      frame = requestAnimationFrame(() => {
        if (box.current) fill(box.current, saved.fields);
        busy.current = false;
        setRestored(true);
      });
    } catch {
      busy.current = false; // storage blocked or an unreadable draft: start with an empty form
    }
    return () => cancelAnimationFrame(frame);
  }, [key]);

  const save = () => {
    if (busy.current || !box.current) return;
    const fields = inputs(box.current)
      .filter((el) => !isTick(el) || el.checked)
      .map((el) => [el.name, el.value] as [string, string]);
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), fields }));
    } catch {}
  };

  return (
    <div ref={box} onChange={save}>
      {restored && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-tone-soft py-1.5 pr-1.5 pl-4 text-[15px]"
        >
          {t("draftKept")}
          <button
            type="button"
            onClick={() => {
              clear();
              setRestored(false);
              setRound((r) => r + 1);
            }}
            className="h-11 shrink-0 rounded-full px-3 font-semibold text-tone"
          >
            {t("draftAgain")}
          </button>
        </div>
      )}
      <div key={round}>{children(clear)}</div>
    </div>
  );
}
