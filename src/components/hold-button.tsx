"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const HOLD_MS = 2000;

/** Deletes only after a 2 second press (finger, mouse, Enter or Space), so one wrong tap can't. */
export function HoldButton({
  label,
  disabled,
  onHeld,
  className,
}: {
  label: string;
  disabled?: boolean;
  onHeld: () => void;
  className?: string;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number>(undefined);
  const pressed = useRef(false);
  const start = () => {
    if (disabled || holding) return;
    pressed.current = true;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onHeld();
    }, HOLD_MS);
  };
  const stop = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      disabled={disabled}
      data-label={label}
      data-holding={holding || undefined}
      onPointerDown={(e) => e.button === 0 && start()}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!e.repeat) start();
      }}
      onKeyUp={stop}
      onBlur={stop}
      onClick={() => {
        // A screen reader "clicks" without pressing: it can't hold, so ask instead.
        if (!pressed.current && window.confirm(label)) onHeld();
        pressed.current = false;
      }}
      className={cn("hold", className)}
    >
      {label}
    </button>
  );
}
