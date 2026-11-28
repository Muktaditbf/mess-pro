/** Placeholder shaped like a page header and a list, shown while signed-in data loads. */
export function PageSkeleton() {
  return (
    <div
      aria-hidden
      className="flex animate-pulse flex-col gap-8 motion-reduce:animate-none"
    >
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-2">
          <div className="h-8 w-48 rounded-lg bg-line" />
          <div className="h-4 w-32 rounded bg-line" />
        </div>
        <div className="size-11 rounded-full bg-line" />
      </div>
      <div className="h-24 w-full max-w-md rounded-block bg-line" />
      <div className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-14 w-full rounded-lg bg-line/70" />
        ))}
      </div>
    </div>
  );
}
