// The server's clock, kept moving: the instant the API reported when the page loaded plus the time elapsed since, re-read every 30 s.
// A card or slip left open past tip must close (nothing after tip), and a fixture night (a clock in 2024) must stay where its own clock
// says, so this is the server's instant plus elapsed time, never the browser's own date.
import { useEffect, useRef, useState } from "preact/hooks";
import { instantMs } from "./time";

export const CLOCK_TICK_MS = 30_000;

/** The ISO instant of "now" on the server's clock, or null when the server gave none. */
export function useServerClock(serverClockUtc: string | null | undefined): string | null {
  const base = serverClockUtc === null || serverClockUtc === undefined ? Number.NaN : instantMs(serverClockUtc);
  const at = useRef<{ server: number; local: number }>({ server: base, local: Date.now() });
  if (at.current.server !== base) at.current = { server: base, local: Date.now() };
  const read = (): string | null => (Number.isNaN(base) ? null : new Date(at.current.server + (Date.now() - at.current.local)).toISOString());
  const [now, setNow] = useState<string | null>(read);
  useEffect(() => {
    const t = setInterval(() => {
      setNow(read());
    }, CLOCK_TICK_MS);
    return () => {
      clearInterval(t);
    };
  }, [base]);
  return now ?? read();
}
