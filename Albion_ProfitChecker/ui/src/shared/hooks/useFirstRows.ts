import { startTransition, useEffect, useState } from "react";

/** what fills the tallest screen a few times over */
const FIRST = 40;

/**
 * How many rows of a long list to draw: the first ones with the page, all of them right after they are on the
 * screen. On a phone 270 rows at once hold up everything for seconds; so nobody sees that the rest comes later.
 */
export function useFirstRows(ready: boolean): number {
  const [count, setCount] = useState(FIRST);
  useEffect(() => {
    if (!ready || count !== FIRST) return;
    let timer = 0;
    // the frame with the first rows is painted before the timer runs
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => startTransition(() => setCount(Infinity)), 60);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [ready, count]);
  return count;
}
