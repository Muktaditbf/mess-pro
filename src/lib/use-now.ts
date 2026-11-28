"use client";

import { useEffect, useState } from "react";

/**
 * The current time for client components. The first render uses the server's time (`serverNow`, ISO), so the
 * server HTML and the browser's first render match; after that it follows the clock (every minute by default).
 */
export function useNow(serverNow: string, everyMs = 60_000) {
  const [now, setNow] = useState(() => new Date(serverNow));
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [everyMs]);
  return now;
}
