/** Round "হিসাব বন্ধ / Closed" stamp shown on a closed month's statement (animation in globals.css). */
export function Stamp({ month }: { month: string }) {
  return (
    <div
      aria-hidden
      className="stamp pointer-events-none absolute top-6 right-4 flex size-32 flex-col items-center justify-center rounded-full border-4 border-double border-chili text-center text-chili sm:right-8"
    >
      <span className="font-heading text-[20px] leading-tight font-bold">
        হিসাব বন্ধ
      </span>
      <span className="text-[13px] font-semibold tracking-wide">Closed</span>
      <span className="text-[11px]">{month}</span>
    </div>
  );
}
