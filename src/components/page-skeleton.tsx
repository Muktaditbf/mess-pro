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

/** The same for the Overview: its blocks in their places, so nothing jumps when the numbers arrive. */
export function OverviewSkeleton() {
  return (
    <div
      aria-hidden
      className="flex animate-pulse flex-col gap-8 motion-reduce:animate-none"
    >
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-2">
          <div className="h-8 w-44 rounded-lg bg-line" />
          <div className="h-4 w-36 rounded bg-line" />
        </div>
        <div className="h-11 w-36 rounded-full bg-line" />
      </div>
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-6">
        <div className="h-44 rounded-block bg-line md:col-start-1" />
        <div className="h-96 rounded-block bg-line/70 md:col-start-2 md:row-span-2 md:row-start-1" />
        <div className="grid grid-cols-2 gap-3 md:col-start-1">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-tile bg-line/70" />
          ))}
        </div>
      </div>
    </div>
  );
}
