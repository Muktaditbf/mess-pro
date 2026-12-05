"use client";

import { Moon, Palette, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const ACCENTS = [
  { id: "green", swatch: "#22c55e" },
  { id: "blue", swatch: "#3b82f6" },
  { id: "orange", swatch: "#f97316" },
  { id: "mint", swatch: "#2dd4bf" },
] as const;
type Accent = (typeof ACCENTS)[number]["id"];

/**
 * Light or dark, and the accent colour. Both are each person's own choice, kept in this browser. The accent is
 * applied through data-accent on <html> (see globals.css) and set before the first paint (see the layout).
 */
export function AppearanceMenu() {
  const t = useTranslations("chrome");
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  // Read when the page loads in the browser; the options only render once the menu is open, so this can't mismatch.
  const [accent, setAccent] = useState<Accent>(() =>
    typeof document === "undefined"
      ? "green"
      : ((document.documentElement.getAttribute("data-accent") as Accent) ??
        "green"),
  );
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && box.current?.contains(e.target as Node))
        return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const pick = (next: Accent) => {
    setAccent(next);
    document.documentElement.setAttribute("data-accent", next);
    try {
      localStorage.setItem("mp-accent", next);
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={t("appearance")}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
      >
        <Palette className="size-5" strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <div className="glass absolute top-full right-0 z-50 mt-2 flex w-60 flex-col gap-4 rounded-2xl border border-line p-4 shadow-raised">
          <div role="group" aria-label={t("themeLabel")}>
            <p className="mb-2 text-[13px] font-medium text-ink-muted">
              {t("themeLabel")}
            </p>
            <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
              {(
                [
                  ["light", Sun, t("light")],
                  ["dark", Moon, t("dark")],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={resolvedTheme === id}
                  onClick={() => setTheme(id)}
                  className="flex h-10 items-center justify-center gap-2 rounded-full text-[14px] font-medium text-ink-muted aria-pressed:bg-tone aria-pressed:text-on-tone"
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div role="radiogroup" aria-label={t("accent")}>
            <p className="mb-2 text-[13px] font-medium text-ink-muted">
              {t("accent")}
            </p>
            <div className="flex justify-between">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={accent === a.id}
                  aria-label={t(`accent_${a.id}`)}
                  onClick={() => pick(a.id)}
                  className={cn(
                    "size-11 rounded-full border-2 border-transparent transition-transform hover:scale-105",
                    accent === a.id &&
                      "ring-2 ring-ink ring-offset-2 ring-offset-transparent",
                  )}
                  style={{ background: a.swatch }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
