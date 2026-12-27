"use client";

import { Moon, Palette, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useState } from "react";
import { useMenu } from "@/components/use-menu";
import { cn } from "@/lib/utils";

const ACCENTS = [
  { id: "green", swatch: "#22c55e" },
  { id: "blue", swatch: "#3b82f6" },
  { id: "orange", swatch: "#f97316" },
  { id: "mint", swatch: "#2dd4bf" },
] as const;
type Accent = (typeof ACCENTS)[number]["id"];

// Aurora follows light/dark and the accent; the preset is fixed (see globals.css). Swatches: background, accent.
const PRESETS = [
  { id: "aurora", mode: null, swatch: ["#f8f1ea", "#15803d"] },
  { id: "pearl", mode: "light", swatch: ["#eaeff6", "#2563eb"] },
] as const;
type Preset = (typeof PRESETS)[number]["id"];

const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
};

/**
 * The theme (Aurora or a preset), and for Aurora light or dark and the accent colour. Each person's own choice,
 * kept in this browser, applied through data-theme / data-accent on <html> (see globals.css) and set before the
 * first paint (see the layout).
 */
export function AppearanceMenu() {
  const t = useTranslations("chrome");
  const { resolvedTheme, setTheme } = useTheme();
  const { open, setOpen, box } = useMenu();
  // Rendered from the first opening on (then only hidden), so it can also close softly.
  const [used, setUsed] = useState(false);
  // Read when the page loads in the browser; the options only render once the menu is open, so this can't mismatch.
  // From storage, not <html>: while a preset is on, <html> has no data-accent but Aurora's choice is kept.
  const [accent, setAccent] = useState<Accent>(() => {
    try {
      const saved = localStorage.getItem("mp-accent");
      return ACCENTS.some((a) => a.id === saved) ? (saved as Accent) : "green";
    } catch {
      return "green"; // on the server, or storage blocked
    }
  });
  const [preset, setPreset] = useState<Preset>(() =>
    typeof document === "undefined"
      ? "aurora"
      : ((document.documentElement.getAttribute("data-theme") as Preset) ??
        "aurora"),
  );

  const pick = (next: Accent) => {
    setAccent(next);
    document.documentElement.setAttribute("data-accent", next);
    store("mp-accent", next);
  };

  const choose = (next: (typeof PRESETS)[number]) => {
    const root = document.documentElement;
    setPreset(next.id);
    if (next.mode) {
      root.setAttribute("data-theme", next.id);
      root.removeAttribute("data-accent");
      store("mp-theme", next.id);
      setTheme(next.mode);
    } else {
      root.removeAttribute("data-theme");
      root.setAttribute("data-accent", accent);
      store("mp-theme", null);
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={t("appearance")}
        data-tip={t("appearance")}
        data-tip-end=""
        aria-expanded={open}
        onClick={() => {
          setUsed(true);
          setOpen((o) => !o);
        }}
        className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-accent hover:text-ink"
      >
        <Palette className="size-5" strokeWidth={1.75} aria-hidden />
      </button>
      {used && (
        <div
          hidden={!open}
          className="menu glass absolute top-full right-0 z-50 mt-2 flex w-64 flex-col gap-4 rounded-2xl border border-line p-4 shadow-raised"
        >
          <div role="radiogroup" aria-label={t("styleLabel")}>
            <p className="mb-2 text-[13px] font-medium text-ink-muted">
              {t("styleLabel")}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={preset === p.id}
                  onClick={() => choose(p)}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-2.5 py-1 text-left text-[13px] leading-tight font-medium aria-checked:border-tone aria-checked:ring-1 aria-checked:ring-tone"
                >
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 overflow-hidden rounded-full border border-line"
                  >
                    <span
                      className="w-1/2"
                      style={{ background: p.swatch[0] }}
                    />
                    <span
                      className="w-1/2"
                      style={{ background: p.swatch[1] }}
                    />
                  </span>
                  {t(`style_${p.id}`)}
                </button>
              ))}
            </div>
          </div>
          {preset === "aurora" && (
            <>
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
                        "size-11 rounded-full border-2 border-transparent",
                        accent === a.id &&
                          "ring-2 ring-ink ring-offset-2 ring-offset-transparent",
                      )}
                      style={{ background: a.swatch }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
